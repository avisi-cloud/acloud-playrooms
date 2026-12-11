//go:build gui

package gui

import (
	"embed"
	"strings"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
	"github.com/wailsapp/wails/v3/pkg/services/dock"
	"github.com/wailsapp/wails/v3/pkg/services/notifications"

	"github.com/avisi-cloud/acloud-playrooms/backend/local"
)

//go:embed all:frontend/dist
var assets embed.FS

// RunDesktopApplication blocks until the app exits and must run on the main goroutine.
func RunDesktopApplication(appVersion string) error {
	notificationService := notifications.New()
	dockService := dock.New()
	appService := &App{appVersion: appVersion, notifications: notificationService, dock: dockService}
	secondLaunch := &secondLaunchWindow{}
	app := application.New(application.Options{
		Name:        "Acloud Playrooms",
		Description: "Acloud Playrooms",
		Services: []application.Service{
			application.NewService(notificationService),
			application.NewService(dockService),
			application.NewService(appService),
		},
		Assets: application.AssetOptions{
			Handler: serveAppIndexForAngularRoutes(application.BundledAssetFileServer(assets)),
		},
		Mac: application.MacOptions{
			ApplicationShouldTerminateAfterLastWindowClosed: true,
		},
		SingleInstance: singleInstanceOptions(secondLaunch),
	})

	emitMenuAction := func(action menuAction) {
		app.Event.EmitEvent(&application.CustomEvent{Name: "menu:action", Data: string(action)})
	}
	app.Menu.Set(buildApplicationMenu(emitMenuAction))

	window := app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:            "Acloud Playrooms",
		Width:            1280,
		Height:           800,
		MinWidth:         900,
		MinHeight:        650,
		BackgroundColour: windowBackgroundColour(local.CachedTheme()),
		// Startup deadlines show the window even if the first page load or login check is missing.
		Hidden: true,
		Mac: application.MacWindow{
			TitleBar: application.MacTitleBar{
				AppearsTransparent: true,
				HideTitle:          true,
				Hide:               false,
				FullSizeContent:    true,
			},
		},
		URL: "/",
	})
	// The window is already hidden; this hides the Dock icon too, and showMainWindow brings it back.
	startMainWindowUnlessLaunchedAtLogin(window, func() {
		// Dock calls must not run on the main thread, which may be where the start signal arrives.
		requested := appService.dockWindow.requestHide()
		go appService.dockWindow.hide(appService.dock, requested, func() {})
	})
	appService.loginItem = app.Autostart

	showMainWindow := func() {
		// Native notification callbacks may run on the main thread; Dock calls must not.
		go func() {
			err := appService.dockWindow.show(appService.dock, func() {
				window.Show()
				restoreMainWindow(window)
				window.Focus()
			})
			if err != nil {
				window.Error("Could not restore Dock badge: %v", err)
			}
		}()
	}
	delivery := &deepLinkDelivery{send: func(url string) {
		app.Event.Emit("deep-link:open", url)
	}}
	openDeepLink := func(url string) {
		showMainWindow()
		delivery.open(url)
	}
	app.Event.On("deep-link:ready", func(_ *application.CustomEvent) {
		delivery.frontendReady()
	})
	app.Event.OnApplicationEvent(events.Common.ApplicationLaunchedWithUrl, func(event *application.ApplicationEvent) {
		openDeepLink(event.Context().URL())
	})
	// Wails' own reopen handler only calls Show; a Dock click or a relaunch from Finder or Spotlight should also restore and focus.
	app.Event.OnApplicationEvent(events.Mac.ApplicationShouldHandleReopen, func(event *application.ApplicationEvent) {
		if !event.Context().HasVisibleWindows() {
			showMainWindow()
		}
	})
	appService.showMainWindow = showMainWindow
	secondLaunch.setHandlers(showMainWindow, openDeepLink)
	window.RegisterHook(events.Common.WindowClosing, func(event *application.WindowEvent) {
		action := appService.windowClose.action()
		if action == windowCloseQuit {
			return
		}
		event.Cancel()
		if action == windowCloseKeepRunning {
			requested := appService.dockWindow.requestHide()
			go appService.dockWindow.hide(appService.dock, requested, func() { window.Hide() })
			return
		}
		if appService.windowClose.startQuestion() {
			go appService.windowClose.ask(windowCloseHandlers{
				question: func(answer func(windowCloseAction)) {
					dialog := app.Dialog.Question().SetTitle("Keep Acloud Playrooms running in the menu bar?").
						SetMessage("You can reopen the window from the menu bar and change this in Settings.").AttachToWindow(window)
					dialog.AddButton("Keep running").SetAsDefault().OnClick(func() { answer(windowCloseKeepRunning) })
					dialog.AddButton("Quit").OnClick(func() { answer(windowCloseQuit) })
					dialog.AddButton("Cancel").SetAsCancel().OnClick(func() { answer(windowCloseAsk) })
					dialog.Show()
				},
				saveChoice: func(keepRunning bool) { app.Event.Emit("window:close-choice", keepRunning) },
				hide: func() {
					appService.dockWindow.hide(appService.dock, appService.dockWindow.requestHide(), func() { window.Hide() })
				},
				quit: app.Quit,
				warn: func() {
					window.Error("Window close choice was not acknowledged within five seconds; quitting without a saved choice")
				},
			}, windowCloseSaveTimeout)
		}
	})
	appService.menuBar = startMenuBar(app, func(request menuBarRequest) {
		routeMenuBarRequest(request, menuBarHandlers{
			showWindow:     showMainWindow,
			emitMenuAction: emitMenuAction,
			quit:           app.Quit,
			sendToFrontend: func(request menuBarRequest) {
				app.Event.EmitEvent(&application.CustomEvent{Name: "menu-bar:action", Data: request})
			},
			copyText: app.Clipboard.SetText,
			openURL:  app.Browser.OpenURL,
		})
	})

	notificationService.OnNotificationResponse(func(result notifications.NotificationResult) {
		if result.Error == nil && strings.HasPrefix(result.Response.ID, "schedule:") {
			if result.Response.ActionIdentifier == notifications.DefaultActionIdentifier {
				showMainWindow()
			} else {
				go appService.RunScheduleAction(result.Response.ID, local.ScheduleAction(result.Response.ActionIdentifier))
			}
			return
		}
		if result.Error != nil || result.Response.ActionIdentifier != notifications.DefaultActionIdentifier {
			return
		}
		showMainWindow()
		app.Event.EmitEvent(&application.CustomEvent{Name: "notification:clicked", Data: result.Response.ID})
	})

	return app.Run()
}

// minimisedWindow is the part of a window that restoreMainWindow needs.
type minimisedWindow interface {
	IsMinimised() bool
	UnMinimise()
}

// restoreMainWindow only un-minimises: Wails' Restore also leaves full screen and maximised, so a window hidden in full screen would come back windowed.
func restoreMainWindow(window minimisedWindow) {
	if window.IsMinimised() {
		window.UnMinimise()
	}
}

type menuAction string

const (
	menuSettings      menuAction = "settings"
	menuNewPlayroom   menuAction = "new-playroom"
	menuRefresh       menuAction = "refresh"
	menuSearch        menuAction = "search"
	menuThemeLight    menuAction = "theme-light"
	menuThemeDark     menuAction = "theme-dark"
	menuThemeSystem   menuAction = "theme-system"
	menuPlayrooms     menuAction = "playrooms"
	menuPlayhouses    menuAction = "playhouses"
	menuDefaults      menuAction = "defaults"
	menuOverview      menuAction = "overview"
	menuDocumentation menuAction = "documentation"
	menuReportIssue   menuAction = "report-issue"
)

// buildApplicationMenu gives every app action the same frontend dispatch path.
func buildApplicationMenu(emit func(menuAction)) *application.Menu {
	menu := application.NewMenu()
	appMenu := menu.AddSubmenu("Acloud Playrooms")
	appMenu.AddRole(application.About)
	addMenuAction(appMenu, "Settings…", "Cmd+,", menuSettings, emit)
	appMenu.AddSeparator()
	appMenu.AddRole(application.Hide)
	appMenu.AddRole(application.HideOthers)
	appMenu.AddRole(application.UnHide)
	appMenu.AddSeparator()
	appMenu.AddRole(application.Quit)

	file := menu.AddSubmenu("File")
	addMenuAction(file, "New Playroom", "Cmd+N", menuNewPlayroom, emit)
	file.AddRole(application.CloseWindow)
	menu.AddRole(application.EditMenu)
	addViewMenu(menu, emit)
	goMenu := menu.AddSubmenu("Go")
	addMenuAction(goMenu, "Playrooms", "Cmd+1", menuPlayrooms, emit)
	addMenuAction(goMenu, "Playhouses", "Cmd+2", menuPlayhouses, emit)
	addMenuAction(goMenu, "Defaults", "", menuDefaults, emit)
	menu.AddRole(application.WindowMenu)
	help := menu.AddSubmenu("Help")
	addMenuAction(help, "Keyboard Shortcuts", "", menuOverview, emit)
	addMenuAction(help, "Documentation", "", menuDocumentation, emit)
	addMenuAction(help, "Report an issue", "", menuReportIssue, emit)
	return menu
}

func addMenuAction(menu *application.Menu, label, accelerator string, action menuAction, emit func(menuAction)) {
	item := menu.Add(label).OnClick(func(_ *application.Context) { emit(action) })
	if accelerator != "" {
		item.SetAccelerator(accelerator)
	}
}

func addViewMenu(menu *application.Menu, emit func(menuAction)) {
	view := menu.AddSubmenu("View")
	addMenuAction(view, "Refresh", "Cmd+R", menuRefresh, emit)
	addMenuAction(view, "Focus Search", "Cmd+F", menuSearch, emit)
	theme := view.AddSubmenu("Theme")
	addMenuAction(theme, "Light", "", menuThemeLight, emit)
	addMenuAction(theme, "Dark", "", menuThemeDark, emit)
	addMenuAction(theme, "System", "", menuThemeSystem, emit)
}
