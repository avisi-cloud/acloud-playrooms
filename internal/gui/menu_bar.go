//go:build gui

package gui

import (
	_ "embed"
	"fmt"
	"log"
	"strings"
	"sync"

	"github.com/avisi-cloud/acloud-playrooms/backend/local"
	"github.com/wailsapp/wails/v3/pkg/application"
)

//go:embed assets/menu-bar-icon.png
var menuBarIcon []byte

//go:embed assets/menu-bar-icon-busy.png
var menuBarIconBusyImage []byte

//go:embed assets/menu-bar-icon-failed.png
var menuBarIconFailedImage []byte

type menuBarIconState string

const (
	menuBarIconNormal menuBarIconState = "normal"
	menuBarIconBusy   menuBarIconState = "busy"
	menuBarIconFailed menuBarIconState = "failed"
)

// describeMenuBarIcon keeps failures visible until the owned room leaves the failed state.
func describeMenuBarIcon(rooms MenuBarRooms) menuBarIconState {
	if !rooms.SignedIn || rooms.Playhouse == "" || !rooms.Loaded {
		return menuBarIconNormal
	}
	state := menuBarIconNormal
	for _, room := range rooms.Rooms {
		if !room.Mine {
			continue
		}
		if room.Status == MenuBarRoomFailed {
			return menuBarIconFailed
		}
		if room.PendingOperation != "" || room.Status == MenuBarRoomCreating || room.Status == MenuBarRoomStarting || room.Status == MenuBarRoomDeleting {
			state = menuBarIconBusy
		}
	}
	return state
}

type menuBarTray interface {
	SetTemplateIcon([]byte) *application.SystemTray
}

// updateIcon needs the mutex held, so repeated room pushes cannot reset the same icon.
func (bar *menuBar) updateIcon() {
	state := describeMenuBarIcon(bar.rooms)
	if state == bar.iconState {
		return
	}
	icon := menuBarIcon
	switch state {
	case menuBarIconBusy:
		icon = menuBarIconBusyImage
	case menuBarIconFailed:
		icon = menuBarIconFailedImage
	}
	bar.tray.SetTemplateIcon(icon)
	bar.iconState = state
}

// menuBarStatusTone is the colour of a room's status dot; it mirrors STATUS[status].tone in status.ts.
type menuBarStatusTone string

const (
	menuBarToneOK   menuBarStatusTone = "ok"
	menuBarToneBusy menuBarStatusTone = "busy"
	menuBarToneWarn menuBarStatusTone = "warn"
	menuBarToneIdle menuBarStatusTone = "idle"
	menuBarToneBad  menuBarStatusTone = "bad"
)

var (
	//go:embed assets/menu-bar-status-ok.png
	menuBarStatusDotOK []byte
	//go:embed assets/menu-bar-status-busy.png
	menuBarStatusDotBusy []byte
	//go:embed assets/menu-bar-status-warn.png
	menuBarStatusDotWarn []byte
	//go:embed assets/menu-bar-status-idle.png
	menuBarStatusDotIdle []byte
	//go:embed assets/menu-bar-status-bad.png
	menuBarStatusDotBad []byte
)

var menuBarStatusDots = map[menuBarStatusTone][]byte{
	menuBarToneOK:   menuBarStatusDotOK,
	menuBarToneBusy: menuBarStatusDotBusy,
	menuBarToneWarn: menuBarStatusDotWarn,
	menuBarToneIdle: menuBarStatusDotIdle,
	menuBarToneBad:  menuBarStatusDotBad,
}

// MenuBarRoomStatus is the frontend's room status key.
type MenuBarRoomStatus string

const (
	MenuBarRoomReady    MenuBarRoomStatus = "ready"
	MenuBarRoomCreating MenuBarRoomStatus = "creating"
	MenuBarRoomStarting MenuBarRoomStatus = "starting"
	MenuBarRoomNoHost   MenuBarRoomStatus = "no-host"
	MenuBarRoomStopped  MenuBarRoomStatus = "stopped"
	MenuBarRoomDeleting MenuBarRoomStatus = "deleting"
	MenuBarRoomFailed   MenuBarRoomStatus = "failed"
	MenuBarRoomUnknown  MenuBarRoomStatus = "unknown"
)

func (status MenuBarRoomStatus) validate() error {
	switch status {
	case MenuBarRoomReady, MenuBarRoomCreating, MenuBarRoomStarting, MenuBarRoomNoHost,
		MenuBarRoomStopped, MenuBarRoomDeleting, MenuBarRoomFailed, MenuBarRoomUnknown:
		return nil
	}
	return fmt.Errorf("unknown room status %q for the menu bar", status)
}

// MenuBarRoom is one room as the room list shows it.
type MenuBarRoom struct {
	Name string
	// Mine is true only for a reported owner matching the signed-in user.
	Mine   bool
	Status MenuBarRoomStatus
	// StatusLabel is the status text the room card shows.
	StatusLabel string
	// PendingOperation is the running task, such as "Starting"; blank when none.
	PendingOperation string
	// Host is the reported SSH host; blank when not reported, "tunnel" for a port-forward tunnel.
	Host string
	// ConnectionLabel names how SSH reaches the room, such as "Tailscale".
	ConnectionLabel string
	// SSHCommand is what Copy SSH command copies; the frontend builds it, so Go never knows the alias.
	SSHCommand string
	// AgeLabel is the age the room card shows, such as "3h"; blank when not reported.
	AgeLabel string
	// PortsReported is false when acloud did not report the forwards, so none is not claimed.
	PortsReported bool
	PortForwards  []MenuBarPortForward
}

// MenuBarPortForward is one forwarded port of a room.
type MenuBarPortForward struct {
	Port       int
	TargetPort int
	// URL opens the port in the browser; blank when no port link is allowed.
	URL string
}

// MenuBarRooms is the frontend's room list for the current playhouse.
type MenuBarRooms struct {
	Playhouse        string
	Playhouses       []string
	PlayhousesLoaded bool
	// Loaded is false until a room list for Playhouse has come back.
	Loaded bool
	Rooms  []MenuBarRoom
	// SignedIn and Account are the frontend's signed-in account; Account is blank when not reported.
	SignedIn bool
	Account  string
	// Context and Organisation are the acloud scope; blank when not reported.
	Context      string
	Organisation string
	// UsesTailscale is true when a listed room has a .ts.net host; only then is Tailscale read.
	UsesTailscale bool
}

func (rooms MenuBarRooms) validate() error {
	for _, room := range rooms.Rooms {
		if room.Name == "" {
			return fmt.Errorf("a menu bar room has no name")
		}
		if err := room.Status.validate(); err != nil {
			return err
		}
		if !room.PortsReported && len(room.PortForwards) > 0 {
			return fmt.Errorf("room %q has forwarded ports that are not reported", room.Name)
		}
		for _, forward := range room.PortForwards {
			if forward.URL != "" && !strings.HasPrefix(forward.URL, "http://") && !strings.HasPrefix(forward.URL, "https://") {
				return fmt.Errorf("port %d of room %q has a link that is not http or https", forward.Port, room.Name)
			}
		}
	}
	return nil
}

type menuBarAction string

const (
	menuBarSwitchPlayhouse menuBarAction = "switch-playhouse"
	menuBarConnect         menuBarAction = "connect"
	menuBarOpenInEditor    menuBarAction = "open-in-editor"
	menuBarStart           menuBarAction = "start"
	menuBarStop            menuBarAction = "stop"
	menuBarCreateSimilar   menuBarAction = "create-similar"
	menuBarOpenWindow      menuBarAction = "open-window"
	menuBarNewPlayroom     menuBarAction = "new-playroom"
	menuBarQuit            menuBarAction = "quit"
	menuBarCopy            menuBarAction = "copy"
	menuBarOpenURL         menuBarAction = "open-url"
)

// menuBarRequest is what a click asks for; room actions travel to the frontend as is.
type menuBarRequest struct {
	Action    menuBarAction `json:"action"`
	Room      string        `json:"room,omitempty"`
	Playhouse string        `json:"playhouse,omitempty"`
	// Text is what copy puts on the clipboard.
	Text string `json:"text,omitempty"`
	// URL is what open-url opens in the browser.
	URL string `json:"url,omitempty"`
}

// menuBarItem is a separator, a command (Request), a submenu (Submenu) or else disabled text.
type menuBarItem struct {
	Label     string
	Separator bool
	Checked   bool
	Request   *menuBarRequest
	// Tooltip says what a click does where the label cannot.
	Tooltip string
	Submenu []menuBarItem
	// StatusTone picks the status dot of a room row; blank for other rows.
	StatusTone menuBarStatusTone
}

// describeMenuBar turns the room list into rows, so the native menu holds no decisions.
func describeMenuBar(rooms MenuBarRooms, tailscale tailscaleReading) []menuBarItem {
	items := describeMenuBarHeader(rooms, tailscale)
	items = append(items, describeMenuBarPlayhouses(rooms))
	switch {
	case rooms.Playhouse == "":
		// The playhouse submenu already says no playhouse is selected.
	case !rooms.Loaded:
		items = append(items, menuBarItem{Label: "Playrooms not loaded yet"})
	case len(rooms.Rooms) == 0:
		items = append(items, menuBarItem{Label: "No playrooms"})
	default:
		for _, room := range rooms.Rooms {
			items = append(items, describeMenuBarRoom(rooms.Playhouse, room))
		}
	}
	return append(items,
		menuBarItem{Separator: true},
		menuBarItem{Label: "Open Acloud Playrooms", Request: &menuBarRequest{Action: menuBarOpenWindow}},
		menuBarItem{Label: "New Playroom", Request: &menuBarRequest{Action: menuBarNewPlayroom}},
		menuBarItem{Separator: true},
		menuBarItem{Label: "Quit Acloud Playrooms", Request: &menuBarRequest{Action: menuBarQuit}},
	)
}

// describeMenuBarHeader is the disabled info rows: account, scope and, when needed, Tailscale.
func describeMenuBarHeader(rooms MenuBarRooms, tailscale tailscaleReading) []menuBarItem {
	account := "Not signed in"
	if rooms.SignedIn {
		account = "Signed in as " + reportedOrNot(rooms.Account)
	}
	items := []menuBarItem{
		{Label: account},
		{Label: reportedOrNot(rooms.Context) + " · " + reportedOrNot(rooms.Organisation)},
	}
	if rooms.UsesTailscale {
		items = append(items, menuBarItem{Label: "Tailscale: " + tailscaleLabel(tailscale)})
	}
	return append(items, menuBarItem{Separator: true})
}

func tailscaleLabel(reading tailscaleReading) string {
	if !reading.Reported {
		return "Not reported"
	}
	switch reading.State {
	case local.TailscaleConnected:
		return "Connected"
	case local.TailscaleLoggedOut:
		return "Not logged in"
	case local.TailscaleTurnedOff:
		return "Turned off"
	case local.TailscaleWaitingForApproval:
		return "Waiting for approval"
	}
	return "Not reported"
}

func describeMenuBarPlayhouses(rooms MenuBarRooms) menuBarItem {
	label := "No playhouse selected"
	if rooms.Playhouse != "" {
		label = "Playhouse: " + rooms.Playhouse
	}
	rows := []menuBarItem{}
	switch {
	case !rooms.PlayhousesLoaded:
		rows = append(rows, menuBarItem{Label: "Playhouses not loaded yet"})
	case len(rooms.Playhouses) == 0:
		rows = append(rows, menuBarItem{Label: "No playhouses"})
	default:
		for _, slug := range rooms.Playhouses {
			rows = append(rows, menuBarItem{Label: slug, Checked: slug == rooms.Playhouse, Request: &menuBarRequest{Action: menuBarSwitchPlayhouse, Playhouse: slug}})
		}
	}
	return menuBarItem{Label: label, Submenu: rows}
}

// describeMenuBarRoom shows the room's facts, then the same actions as the room card's buttons.
func describeMenuBarRoom(playhouse string, room MenuBarRoom) menuBarItem {
	status := room.StatusLabel
	if room.PendingOperation != "" {
		status = room.PendingOperation + "…"
	}
	rows := append(describeMenuBarRoomInfo(room, status), describeMenuBarRoomActions(playhouse, room)...)
	return menuBarItem{Label: room.Name + " — " + status, Submenu: rows, StatusTone: menuBarStatusToneOf(room)}
}

// menuBarStatusToneOf shows a running task as busy, whatever the room's last status.
func menuBarStatusToneOf(room MenuBarRoom) menuBarStatusTone {
	if room.PendingOperation != "" {
		return menuBarToneBusy
	}
	switch room.Status {
	case MenuBarRoomReady:
		return menuBarToneOK
	case MenuBarRoomCreating, MenuBarRoomStarting, MenuBarRoomDeleting, MenuBarRoomUnknown:
		return menuBarToneBusy
	case MenuBarRoomNoHost:
		return menuBarToneWarn
	case MenuBarRoomStopped:
		return menuBarToneIdle
	case MenuBarRoomFailed:
		return menuBarToneBad
	}
	return ""
}

func describeMenuBarRoomInfo(room MenuBarRoom, status string) []menuBarItem {
	text := func(label string) menuBarItem { return menuBarItem{Label: label} }
	copyRow := func(label, copied string) menuBarItem {
		return menuBarItem{Label: label, Tooltip: "Click to copy", Request: &menuBarRequest{Action: menuBarCopy, Text: copied}}
	}
	rows := []menuBarItem{
		text("Status: " + status),
		text("Connection: " + reportedOrNot(room.ConnectionLabel)),
	}
	// A tunnel is not a host to reach; the connection row already says so.
	switch room.Host {
	case "tunnel":
	case "":
		rows = append(rows, text("SSH host: Not reported"))
	default:
		rows = append(rows, copyRow("SSH host: "+room.Host, room.Host))
	}
	switch {
	case !room.PortsReported:
		rows = append(rows, text("Forwarded ports: Not reported"))
	case len(room.PortForwards) == 0:
		rows = append(rows, text("Forwarded ports: None"))
	}
	for _, forward := range room.PortForwards {
		label := fmt.Sprintf("Port %d → %d", forward.Port, forward.TargetPort)
		if forward.URL == "" {
			rows = append(rows, copyRow(label, fmt.Sprint(forward.Port)))
			continue
		}
		rows = append(rows, menuBarItem{Label: label, Tooltip: "Click to open " + forward.URL, Request: &menuBarRequest{Action: menuBarOpenURL, URL: forward.URL}})
	}
	return append(rows, text("Age: "+reportedOrNot(room.AgeLabel)))
}

// describeMenuBarRoomActions offers actions only when the room card would.
func describeMenuBarRoomActions(playhouse string, room MenuBarRoom) []menuBarItem {
	action := func(actionLabel string, action menuBarAction) menuBarItem {
		return menuBarItem{Label: actionLabel, Request: &menuBarRequest{Action: action, Room: room.Name, Playhouse: playhouse}}
	}
	if room.PendingOperation != "" {
		return nil
	}
	rows := []menuBarItem{}
	switch room.Status {
	case MenuBarRoomReady:
		rows = append(rows,
			menuBarItem{Separator: true},
			action("Connect", menuBarConnect),
			action("Open in editor", menuBarOpenInEditor),
			action("Stop", menuBarStop),
		)
	case MenuBarRoomStopped:
		rows = append(rows, menuBarItem{Separator: true}, action("Start", menuBarStart))
	}
	rows = append(rows, menuBarItem{Separator: true})
	if room.SSHCommand != "" {
		rows = append(rows, menuBarItem{
			Label:   "Copy SSH command",
			Tooltip: "Works after the first Connect or Open.",
			Request: &menuBarRequest{Action: menuBarCopy, Text: room.SSHCommand},
		})
	}
	return append(rows, action("Create similar", menuBarCreateSimilar))
}

func reportedOrNot(value string) string {
	if value == "" {
		return "Not reported"
	}
	return value
}

func renderMenuBar(menu *application.Menu, items []menuBarItem, choose func(menuBarRequest)) {
	for _, item := range items {
		switch {
		case item.Separator:
			menu.AddSeparator()
		case item.Submenu != nil:
			// AddSubmenu does not return the row itself, which SetBitmap needs.
			row := application.NewSubMenuItem(item.Label)
			if dot, ok := menuBarStatusDots[item.StatusTone]; ok {
				row.SetBitmap(dot)
			}
			renderMenuBar(row.GetSubmenu(), item.Submenu, choose)
			menu.Append(application.NewMenuFromItems(row))
		case item.Request != nil:
			request := *item.Request
			row := menu.Add(item.Label).SetChecked(item.Checked).OnClick(func(_ *application.Context) { choose(request) })
			if item.Tooltip != "" {
				row.SetTooltip(item.Tooltip)
			}
		default:
			menu.Add(item.Label).SetEnabled(false)
		}
	}
}

type menuBarHandlers struct {
	showWindow     func()
	emitMenuAction func(menuAction)
	quit           func()
	sendToFrontend func(menuBarRequest)
	// copyText and openURL run natively, so they work while the window is hidden.
	copyText func(string) bool
	openURL  func(string) error
}

// routeMenuBarRequest handles window, quit, copy and open natively; room actions run in the frontend.
func routeMenuBarRequest(request menuBarRequest, handlers menuBarHandlers) {
	switch request.Action {
	case menuBarOpenWindow:
		handlers.showWindow()
	case menuBarNewPlayroom:
		handlers.showWindow()
		handlers.emitMenuAction(menuNewPlayroom)
	case menuBarQuit:
		handlers.quit()
	case menuBarCopy:
		if !handlers.copyText(request.Text) {
			log.Printf("menu bar: could not copy %q", request.Text)
		}
	case menuBarOpenURL:
		if err := handlers.openURL(request.URL); err != nil {
			log.Printf("menu bar: could not open %s: %v", request.URL, err)
		}
	case menuBarSwitchPlayhouse, menuBarConnect, menuBarOpenInEditor, menuBarStart, menuBarStop, menuBarCreateSimilar:
		handlers.sendToFrontend(request)
	default:
		log.Printf("menu bar: ignoring unknown action %q", request.Action)
	}
}

// menuBar keeps one tray menu and rebuilds its rows when the room list or Tailscale changes.
type menuBar struct {
	tray      menuBarTray
	iconState menuBarIconState
	mutex     sync.Mutex
	menu      *application.Menu
	choose    func(menuBarRequest)
	rooms     MenuBarRooms
	tailscale tailscaleReading
	poller    *tailscalePoller
}

func startMenuBar(app *application.App, choose func(menuBarRequest)) *menuBar {
	bar := &menuBar{menu: application.NewMenu(), choose: choose}
	bar.poller = newTailscalePoller(bar.showTailscale)
	bar.render()
	tray := app.SystemTray.New()
	bar.tray = tray
	bar.updateIcon()
	tray.SetMenu(bar.menu)
	return bar
}

// render needs the mutex held.
func (bar *menuBar) render() {
	bar.menu.Clear()
	renderMenuBar(bar.menu, describeMenuBar(bar.rooms, bar.tailscale), bar.choose)
	bar.menu.Update()
}

func (bar *menuBar) ShowRooms(rooms MenuBarRooms) {
	bar.mutex.Lock()
	bar.rooms = rooms
	bar.updateIcon()
	if !rooms.UsesTailscale {
		bar.tailscale = tailscaleReading{}
	}
	bar.render()
	bar.mutex.Unlock()
	// Outside the mutex: Stop waits for a read that may be waiting for it.
	if rooms.UsesTailscale {
		bar.poller.Start()
	} else {
		bar.poller.Stop()
	}
}

func (bar *menuBar) showTailscale(reading tailscaleReading) {
	bar.mutex.Lock()
	defer bar.mutex.Unlock()
	if !bar.rooms.UsesTailscale || reading == bar.tailscale {
		return
	}
	bar.tailscale = reading
	bar.render()
}
