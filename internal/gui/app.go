//go:build gui

package gui

import (
	"context"
	"log"
	"runtime"
	"sync"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"

	"github.com/avisi-cloud/acloud-playrooms/backend/auth"
	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
	"github.com/avisi-cloud/acloud-playrooms/backend/local"
	"github.com/avisi-cloud/acloud-playrooms/backend/playroom"
	"github.com/avisi-cloud/acloud-playrooms/backend/terminal"
)

// App exposes backend operations to the frontend through Wails bindings.
type App struct {
	schedule                    appSchedule
	applicationContext          context.Context
	appVersion                  string
	notifications               desktopNotifier
	dock                        desktopDock
	dockWindow                  dockWindowState
	notificationLock            sync.Mutex
	notificationPermissionAsked bool
	menuBar                     desktopMenuBar
	windowClose                 windowCloseState
	showMainWindow              func()
	loginItem                   desktopLoginItem
	ownRoomOwnersLookup         func() ([]string, error)
	ownRoomOwnersLookupOnce     sync.Once
}

// ServiceStartup connects command events. The standalone app reads acloud state
// through the installed CLI and local config files instead of importing acloud.
func (app *App) ServiceStartup(applicationContext context.Context, _ application.ServiceOptions) error {
	app.applicationContext = applicationContext
	cli.SetEmitter(emitCommandEventToFrontend)
	go app.runSchedule()
	return nil
}

// CancelOperation reports whether a running command was found and cancelled.
func (app *App) CancelOperation(operationID string) bool {
	return cli.Cancel(operationID)
}

// Reads time out; state-changing commands can run until cancelled or shutdown.
const readOperationTimeout = 30 * time.Second

func (app *App) createReadContext() (context.Context, context.CancelFunc) {
	return context.WithTimeout(app.commandContext(), readOperationTimeout)
}

// commandContext follows application shutdown, with a fallback before startup.
func (app *App) commandContext() context.Context {
	if app.applicationContext == nil {
		return context.Background()
	}
	return app.applicationContext
}

func (app *App) GetAppVersion() string {
	return app.appVersion
}

func (app *App) GetAcloudVersion() string {
	return local.AcloudVersion()
}

// GetAcloudCompatibility reports whether the installed acloud is too old for, or
// newer than, the one this GUI was verified against, so the sidebar can say so.
func (app *App) GetAcloudCompatibility() local.AcloudCompatibility {
	return local.DescribeAcloudCompatibility()
}

// IsLoggedIn checks the credentials stored in the CLI configuration.
func (app *App) IsLoggedIn() bool {
	signedIn := local.IsLoggedIn()
	if !signedIn {
		local.ForgetRememberedUserEmailIfSignedOut(app.userEmailSources())
	}
	return signedIn
}

func (app *App) GetCurrentUserName() string {
	return local.CurrentUserName()
}

func (app *App) GetCachedPlayhouse() string {
	return local.CachedPlayhouse()
}

// GetCurrentUserEmail errors when the email is unknown; the acloud user name is no stand-in for it.
func (app *App) GetCurrentUserEmail() (string, error) {
	return local.ResolveUserEmail(app.userEmailSources())
}

func (app *App) userEmailSources() local.UserEmailSources {
	app.ownRoomOwnersLookupOnce.Do(func() {
		app.ownRoomOwnersLookup = local.ThrottleRoomOwnerLookups(app.ownRoomOwners, time.Minute)
	})
	return local.DefaultUserEmailSources(app.ownRoomOwnersLookup)
}

// ownRoomOwners asks for your own rooms, as acloud filters them by your email itself.
func (app *App) ownRoomOwners() ([]string, error) {
	rooms, err := app.ListPlayrooms(playroom.ListInput{Playhouse: local.CachedPlayhouse(), Mine: true})
	if err != nil {
		return nil, err
	}
	owners := make([]string, 0, len(rooms))
	for _, room := range rooms {
		owners = append(owners, room.Owner)
	}
	return owners, nil
}

func (app *App) GetToolStatuses() []local.ToolStatus {
	return local.ToolStatuses()
}

// GetOperatingSystem lets the frontend account for native window controls.
func (app *App) GetOperatingSystem() string {
	return runtime.GOOS
}

// SetWindowTheme remembers the theme and matches the native window background.
func (app *App) SetWindowTheme(theme string) {
	local.SetCachedTheme(theme)
	wailsApplication := application.Get()
	if wailsApplication == nil {
		return
	}
	window := wailsApplication.Window.Current()
	if window == nil {
		return
	}
	window.SetBackgroundColour(windowBackgroundColour(theme))
}

// windowBackgroundColour matches the frontend's --win theme token.
func windowBackgroundColour(theme string) application.RGBA {
	if theme == "light" {
		return application.NewRGBA(245, 247, 250, 255) // #f5f7fa
	}
	return application.NewRGBA(0, 27, 37, 255) // #001b25
}

// LoginWithTerminal waits for the interactive CLI login in the chosen terminal.
func (app *App) LoginWithTerminal(terminalName string, options auth.LoginOptions) error {
	return auth.Login(app.commandContext(), terminal.Emulator(terminalName), options)
}

func (app *App) LoginWithToken(operationID string, options auth.LoginOptions, token string) error {
	return auth.LoginWithToken(app.commandContext(), operationID, options, token)
}

func (app *App) Logout(operationID string) error {
	if err := auth.Logout(app.commandContext(), operationID); err != nil {
		return err
	}
	if err := local.ForgetRememberedUserEmail(app.userEmailSources()); err != nil {
		log.Printf("Could not forget the remembered email: %v", err)
	}
	return nil
}

func (app *App) ListPlayroomImages() []local.ImageEntry {
	return local.ListImages()
}
