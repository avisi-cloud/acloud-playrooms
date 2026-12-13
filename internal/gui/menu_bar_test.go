//go:build gui

package gui

import (
	"bytes"
	"os"
	"reflect"
	"regexp"
	"strings"
	"testing"

	"github.com/avisi-cloud/acloud-playrooms/backend/local"
	"github.com/wailsapp/wails/v3/pkg/application"
)

// describeMenuBarBody drops the three header rows (account, scope, separator) of a menu without Tailscale.
func describeMenuBarBody(rooms MenuBarRooms) []menuBarItem {
	return describeMenuBar(rooms, tailscaleReading{})[3:]
}

func labelsOf(items []menuBarItem) []string {
	labels := []string{}
	for _, item := range items {
		if item.Separator {
			labels = append(labels, "---")
			continue
		}
		labels = append(labels, item.Label)
	}
	return labels
}

func TestMenuBarListsEveryRoomAsASubmenu(t *testing.T) {
	items := describeMenuBarBody(MenuBarRooms{
		Playhouse: "playhouse-platform-dev",
		Loaded:    true,
		Rooms: []MenuBarRoom{
			{Name: "api", Status: MenuBarRoomReady, StatusLabel: "Ready"},
			{Name: "docs", Status: MenuBarRoomStopped, StatusLabel: "Stopped"},
			{Name: "web", Status: MenuBarRoomCreating, StatusLabel: "Creating"},
			{Name: "worker", Status: MenuBarRoomReady, StatusLabel: "Ready", PendingOperation: "Stopping"},
		},
	})

	want := []string{
		"Playhouse: playhouse-platform-dev",
		"api — Ready",
		"docs — Stopped",
		"web — Creating",
		"worker — Stopping…",
		"---",
		"Open Acloud Playrooms",
		"New Playroom",
		"---",
		"Quit Acloud Playrooms",
	}
	if got := labelsOf(items); !reflect.DeepEqual(got, want) {
		t.Fatalf("labels = %q, want %q", got, want)
	}
	if items[0].Request != nil || items[0].Submenu == nil {
		t.Error("the playhouse heading must be a submenu")
	}
	for _, room := range items[1:5] {
		if room.Submenu == nil || room.Request != nil {
			t.Errorf("%q must be a submenu", room.Label)
		}
	}
	wantTones := []menuBarStatusTone{"", menuBarToneOK, menuBarToneIdle, menuBarToneBusy, menuBarToneBusy, "", "", "", "", ""}
	for index, item := range items {
		if item.StatusTone != wantTones[index] {
			t.Errorf("%q: tone = %q, want %q", item.Label, item.StatusTone, wantTones[index])
		}
	}
}

func TestMenuBarRoomToneMatchesTheRoomCardStatusTone(t *testing.T) {
	for _, test := range []struct {
		room MenuBarRoom
		want menuBarStatusTone
	}{
		{MenuBarRoom{Status: MenuBarRoomReady}, menuBarToneOK},
		{MenuBarRoom{Status: MenuBarRoomCreating}, menuBarToneBusy},
		{MenuBarRoom{Status: MenuBarRoomStarting}, menuBarToneBusy},
		{MenuBarRoom{Status: MenuBarRoomNoHost}, menuBarToneWarn},
		{MenuBarRoom{Status: MenuBarRoomStopped}, menuBarToneIdle},
		{MenuBarRoom{Status: MenuBarRoomDeleting}, menuBarToneBusy},
		{MenuBarRoom{Status: MenuBarRoomFailed}, menuBarToneBad},
		{MenuBarRoom{Status: MenuBarRoomUnknown}, menuBarToneBusy},
		{MenuBarRoom{Status: MenuBarRoomReady, PendingOperation: "Stopping"}, menuBarToneBusy},
		{MenuBarRoom{Status: MenuBarRoomStopped, PendingOperation: "Starting"}, menuBarToneBusy},
	} {
		if got := menuBarStatusToneOf(test.room); got != test.want {
			t.Errorf("%+v: tone = %q, want %q", test.room, got, test.want)
		}
	}
}

// frontendStatusTones reads STATUS[status].tone from the real status.ts, so the menu bar cannot drift from the cards.
func frontendStatusTones(t *testing.T) map[string]string {
	t.Helper()
	source, err := os.ReadFile("../../frontend/src/app/shared/data/status.ts")
	if err != nil {
		t.Fatalf("read status.ts: %v", err)
	}
	block := regexp.MustCompile(`(?s)export const STATUS = \{(.*)\} as const;`).FindSubmatch(source)
	if block == nil {
		t.Fatal("status.ts no longer has the shape `export const STATUS = { ... } as const;`; update this test")
	}
	entry := regexp.MustCompile(`(?m)^  '?([a-z-]+)'?: \{\n(?:    .*\n)*?    tone: '([a-z]+)',`)
	tones := map[string]string{}
	for _, match := range entry.FindAllSubmatch(block[1], -1) {
		tones[string(match[1])] = string(match[2])
	}
	if len(tones) == 0 || len(regexp.MustCompile(`(?m)^  '?[a-z-]+'?: \{`).FindAll(block[1], -1)) != len(tones) {
		t.Fatalf("could not read a tone for every STATUS entry in status.ts (read %v); update this test", tones)
	}
	return tones
}

func TestMenuBarStatusTonesMatchStatusTs(t *testing.T) {
	frontend := frontendStatusTones(t)
	goStatuses := []MenuBarRoomStatus{
		MenuBarRoomReady, MenuBarRoomCreating, MenuBarRoomStarting, MenuBarRoomNoHost,
		MenuBarRoomStopped, MenuBarRoomDeleting, MenuBarRoomFailed, MenuBarRoomUnknown,
	}
	seen := map[string]bool{}
	for _, status := range goStatuses {
		seen[string(status)] = true
		want, ok := frontend[string(status)]
		if !ok {
			t.Errorf("status %q is in the menu bar but not in status.ts", status)
			continue
		}
		if err := status.validate(); err != nil {
			t.Errorf("status %q: %v", status, err)
		}
		if got := menuBarStatusToneOf(MenuBarRoom{Status: status}); string(got) != want {
			t.Errorf("status %q: menu bar tone %q, status.ts tone %q", status, got, want)
		}
		if got := menuBarStatusToneOf(MenuBarRoom{Status: status, PendingOperation: "Working"}); got != menuBarToneBusy {
			t.Errorf("status %q with a running task: tone %q, want busy", status, got)
		}
	}
	for status := range frontend {
		if !seen[status] {
			t.Errorf("status %q is in status.ts but has no menu bar status", status)
		}
	}
}

func TestMenuBarHasAPNGDotForEveryTone(t *testing.T) {
	pngSignature := []byte("\x89PNG\r\n\x1a\n")
	for _, tone := range []menuBarStatusTone{menuBarToneOK, menuBarToneBusy, menuBarToneWarn, menuBarToneIdle, menuBarToneBad} {
		// SetBitmap panics on an empty image, so every tone needs real bytes.
		if dot := menuBarStatusDots[tone]; !bytes.HasPrefix(dot, pngSignature) {
			t.Errorf("tone %q has no PNG dot", tone)
		}
	}
}

func TestMenuBarRoomSubmenuShowsFactsThenTheActionsOfTheRoomCard(t *testing.T) {
	info := []string{"Connection: Not reported", "SSH host: Not reported", "Forwarded ports: Not reported", "Age: Not reported"}
	shared := []string{"---", "Copy SSH command", "Create similar"}
	for _, test := range []struct {
		room MenuBarRoom
		want []string
	}{
		{MenuBarRoom{Name: "api", Status: MenuBarRoomReady, StatusLabel: "Ready", SSHCommand: "ssh playroom-api"},
			append(append(append([]string{"Status: Ready"}, info...), "---", "Connect", "Open in editor", "Stop"), shared...)},
		{MenuBarRoom{Name: "docs", Status: MenuBarRoomStopped, StatusLabel: "Stopped", SSHCommand: "ssh playroom-docs"},
			append(append(append([]string{"Status: Stopped"}, info...), "---", "Start"), shared...)},
		{MenuBarRoom{Name: "web", Status: MenuBarRoomCreating, StatusLabel: "Creating", SSHCommand: "ssh playroom-web"},
			append(append([]string{"Status: Creating"}, info...), shared...)},
		{MenuBarRoom{Name: "web", Status: MenuBarRoomFailed, StatusLabel: "Failed", SSHCommand: "ssh playroom-web"},
			append(append([]string{"Status: Failed"}, info...), shared...)},
		{MenuBarRoom{Name: "worker", Status: MenuBarRoomReady, StatusLabel: "Ready", PendingOperation: "Stopping", SSHCommand: "ssh playroom-worker"},
			append([]string{"Status: Stopping…"}, info...)},
	} {
		got := labelsOf(describeMenuBarRoom("ph", test.room).Submenu)
		if !reflect.DeepEqual(got, test.want) {
			t.Errorf("%+v: rows = %q, want %q", test.room, got, test.want)
		}
	}

	rows := describeMenuBarRoom("ph", MenuBarRoom{Name: "api", Status: MenuBarRoomReady, StatusLabel: "Ready", SSHCommand: "ssh playroom-api"}).Submenu
	if want := (menuBarRequest{Action: menuBarConnect, Room: "api", Playhouse: "ph"}); *rows[6].Request != want {
		t.Errorf("connect request = %+v, want %+v", *rows[6].Request, want)
	}
	copySSH, createSimilar := rows[len(rows)-2], rows[len(rows)-1]
	if want := (menuBarRequest{Action: menuBarCopy, Text: "ssh playroom-api"}); *copySSH.Request != want {
		t.Errorf("copy request = %+v, want the frontend's SSH command %+v", *copySSH.Request, want)
	}
	if copySSH.Tooltip != "Works after the first Connect or Open." {
		t.Errorf("copy tooltip = %q", copySSH.Tooltip)
	}
	if want := (menuBarRequest{Action: menuBarCreateSimilar, Room: "api", Playhouse: "ph"}); *createSimilar.Request != want {
		t.Errorf("create similar request = %+v, want %+v", *createSimilar.Request, want)
	}
}

func TestMenuBarRoomInfoCopiesTheHostAndOpensOrCopiesPorts(t *testing.T) {
	rows := describeMenuBarRoom("ph", MenuBarRoom{
		Name:            "api",
		Status:          MenuBarRoomReady,
		StatusLabel:     "Ready",
		Host:            "api.tail1234.ts.net",
		ConnectionLabel: "Tailscale",
		AgeLabel:        "3h",
		PortsReported:   true,
		PortForwards: []MenuBarPortForward{
			{Port: 8080, TargetPort: 80, URL: "http://api.tail1234.ts.net:8080"},
			{Port: 5432, TargetPort: 5432},
		},
	}).Submenu

	want := []string{"Status: Ready", "Connection: Tailscale", "SSH host: api.tail1234.ts.net", "Port 8080 → 80", "Port 5432 → 5432", "Age: 3h"}
	if got := labelsOf(rows[:6]); !reflect.DeepEqual(got, want) {
		t.Fatalf("rows = %q, want %q", got, want)
	}
	for index, wantRequest := range map[int]menuBarRequest{
		2: {Action: menuBarCopy, Text: "api.tail1234.ts.net"},
		3: {Action: menuBarOpenURL, URL: "http://api.tail1234.ts.net:8080"},
		4: {Action: menuBarCopy, Text: "5432"},
	} {
		if rows[index].Request == nil || *rows[index].Request != wantRequest {
			t.Errorf("%q: request = %+v, want %+v", rows[index].Label, rows[index].Request, wantRequest)
		}
		if rows[index].Tooltip == "" {
			t.Errorf("%q must say what a click does", rows[index].Label)
		}
	}
	for _, index := range []int{0, 1, 5} {
		if rows[index].Request != nil {
			t.Errorf("%q must be plain text", rows[index].Label)
		}
	}
}

func TestMenuBarRoomInfoShowsNoHostRowForATunnelAndSaysWhenNoPortsAreForwarded(t *testing.T) {
	rows := describeMenuBarRoomInfo(MenuBarRoom{
		Name:            "api",
		Status:          MenuBarRoomCreating,
		StatusLabel:     "Creating",
		Host:            "tunnel",
		ConnectionLabel: "Port-forward tunnel",
		AgeLabel:        "5m",
		PortsReported:   true,
	}, "Creating")

	want := []string{"Status: Creating", "Connection: Port-forward tunnel", "Forwarded ports: None", "Age: 5m"}
	if got := labelsOf(rows); !reflect.DeepEqual(got, want) {
		t.Fatalf("rows = %q, want %q", got, want)
	}
	for _, row := range rows {
		if row.Request != nil {
			t.Errorf("%q must be plain text", row.Label)
		}
	}
}

func TestMenuBarSaysWhyItHasNoRooms(t *testing.T) {
	for _, test := range []struct {
		rooms MenuBarRooms
		want  []string
	}{
		{MenuBarRooms{}, []string{"No playhouse selected"}},
		{MenuBarRooms{Playhouse: "playhouse-platform-dev"}, []string{"Playhouse: playhouse-platform-dev", "Playrooms not loaded yet"}},
		{MenuBarRooms{Playhouse: "playhouse-platform-dev", Loaded: true}, []string{"Playhouse: playhouse-platform-dev", "No playrooms"}},
	} {
		got := labelsOf(describeMenuBarBody(test.rooms))
		if !reflect.DeepEqual(got[:len(test.want)], test.want) || got[len(test.want)] != "---" {
			t.Errorf("%+v: labels = %q, want to start with %q", test.rooms, got, test.want)
		}
	}
}

func TestMenuBarRefusesAnUnknownRoomStatus(t *testing.T) {
	app := &App{menuBar: &recordingMenuBar{}}
	err := app.SetMenuBarRooms(MenuBarRooms{Playhouse: "playhouse-platform-dev", Loaded: true, Rooms: []MenuBarRoom{{Name: "api", Status: "running"}}})
	if err == nil || !strings.Contains(err.Error(), `"running"`) {
		t.Fatalf("error = %v, want the unknown status named", err)
	}
	if err := app.SetMenuBarRooms(MenuBarRooms{Rooms: []MenuBarRoom{{Status: MenuBarRoomReady}}}); err == nil {
		t.Fatal("a room without a name must be refused")
	}
	if len(app.menuBar.(*recordingMenuBar).shown) != 0 {
		t.Fatal("refused room lists must not reach the menu bar")
	}
}

func TestMenuBarRefusesPortLinksThatAreNotWebAddresses(t *testing.T) {
	app := &App{menuBar: &recordingMenuBar{}}
	room := func(url string) MenuBarRoom {
		return MenuBarRoom{Name: "api", Status: MenuBarRoomReady, PortsReported: true, PortForwards: []MenuBarPortForward{{Port: 8080, TargetPort: 80, URL: url}}}
	}
	for _, url := range []string{"file:///etc/passwd", "javascript:alert(1)", "api.tail1234.ts.net:8080"} {
		err := app.SetMenuBarRooms(MenuBarRooms{Playhouse: "ph", Loaded: true, Rooms: []MenuBarRoom{room(url)}})
		if err == nil {
			t.Errorf("%q must be refused", url)
		}
	}
	for _, url := range []string{"", "http://api.tail1234.ts.net:8080", "https://api.tail1234.ts.net:8443"} {
		if err := app.SetMenuBarRooms(MenuBarRooms{Playhouse: "ph", Loaded: true, Rooms: []MenuBarRoom{room(url)}}); err != nil {
			t.Errorf("%q: %v", url, err)
		}
	}
	unreported := MenuBarRoom{Name: "api", Status: MenuBarRoomReady, PortForwards: []MenuBarPortForward{{Port: 8080, TargetPort: 80}}}
	if err := app.SetMenuBarRooms(MenuBarRooms{Playhouse: "ph", Loaded: true, Rooms: []MenuBarRoom{unreported}}); err == nil {
		t.Error("forwarded ports that are not reported must be refused")
	}
}

func TestMenuBarShowsTheRoomListItIsGiven(t *testing.T) {
	menuBar := &recordingMenuBar{}
	app := &App{menuBar: menuBar}
	rooms := MenuBarRooms{Playhouse: "playhouse-platform-dev", Loaded: true, Rooms: []MenuBarRoom{{Name: "api", Status: MenuBarRoomReady, StatusLabel: "Ready"}}}
	if err := app.SetMenuBarRooms(rooms); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(menuBar.shown, []MenuBarRooms{rooms}) {
		t.Fatalf("shown = %+v", menuBar.shown)
	}
	if err := (&App{}).SetMenuBarRooms(rooms); err == nil {
		t.Fatal("a missing menu bar must be reported")
	}
}

func TestMenuBarRoutesWindowActionsNativelyAndRoomActionsToTheFrontend(t *testing.T) {
	var calls []string
	handlers := menuBarHandlers{
		copyText: func(text string) bool {
			calls = append(calls, "copy "+text)
			return true
		},
		openURL: func(url string) error {
			calls = append(calls, "open "+url)
			return nil
		},
		showWindow:     func() { calls = append(calls, "show window") },
		emitMenuAction: func(action menuAction) { calls = append(calls, "menu "+string(action)) },
		quit:           func() { calls = append(calls, "quit") },
		sendToFrontend: func(request menuBarRequest) {
			calls = append(calls, "frontend "+string(request.Action)+" "+request.Room+" "+request.Playhouse)
		},
	}
	for _, test := range []struct {
		request menuBarRequest
		want    []string
	}{
		{menuBarRequest{Action: menuBarOpenWindow}, []string{"show window"}},
		{menuBarRequest{Action: menuBarNewPlayroom}, []string{"show window", "menu new-playroom"}},
		{menuBarRequest{Action: menuBarSwitchPlayhouse, Playhouse: "other"}, []string{"frontend switch-playhouse  other"}},
		{menuBarRequest{Action: menuBarQuit}, []string{"quit"}},
		{menuBarRequest{Action: menuBarConnect, Room: "api", Playhouse: "ph"}, []string{"frontend connect api ph"}},
		{menuBarRequest{Action: menuBarOpenInEditor, Room: "api", Playhouse: "ph"}, []string{"frontend open-in-editor api ph"}},
		{menuBarRequest{Action: menuBarStart, Room: "api", Playhouse: "ph"}, []string{"frontend start api ph"}},
		{menuBarRequest{Action: menuBarStop, Room: "api", Playhouse: "ph"}, []string{"frontend stop api ph"}},
		{menuBarRequest{Action: menuBarCreateSimilar, Room: "api", Playhouse: "ph"}, []string{"frontend create-similar api ph"}},
		{menuBarRequest{Action: menuBarCopy, Text: "ssh playroom-api"}, []string{"copy ssh playroom-api"}},
		{menuBarRequest{Action: menuBarCopy, Text: "api.tail1234.ts.net"}, []string{"copy api.tail1234.ts.net"}},
		{menuBarRequest{Action: menuBarOpenURL, URL: "http://api.tail1234.ts.net:8080"}, []string{"open http://api.tail1234.ts.net:8080"}},
		{menuBarRequest{Action: "reboot"}, nil},
	} {
		calls = nil
		routeMenuBarRequest(test.request, handlers)
		if !reflect.DeepEqual(calls, test.want) {
			t.Errorf("%+v: calls = %q, want %q", test.request, calls, test.want)
		}
	}
}

func TestMenuBarRendersRoomsAsSubmenusAndTextAsDisabledRows(t *testing.T) {
	menu := application.NewMenu()
	defer menu.Destroy()
	var chosen []menuBarRequest
	renderMenuBar(menu, describeMenuBarBody(MenuBarRooms{
		Playhouse: "playhouse-platform-dev",
		Loaded:    true,
		Rooms: []MenuBarRoom{
			{Name: "api", Status: MenuBarRoomReady, StatusLabel: "Ready", Host: "api.tail1234.ts.net"},
			{Name: "web", Status: MenuBarRoomCreating, StatusLabel: "Creating"},
		},
	}), func(request menuBarRequest) { chosen = append(chosen, request) })

	if menu.FindByLabel("Playhouse: playhouse-platform-dev").GetSubmenu() == nil {
		t.Error("the playhouse heading must be a submenu")
	}
	for _, label := range []string{"api — Ready", "web — Creating"} {
		if room := menu.FindByLabel(label); room == nil || room.GetSubmenu() == nil {
			t.Errorf("%q must be a submenu", label)
		}
	}
	for _, label := range []string{"SSH host: api.tail1234.ts.net", "Connect", "Open in editor", "Stop", "Open Acloud Playrooms", "New Playroom", "Quit Acloud Playrooms"} {
		if item := menu.FindByLabel(label); item == nil || !item.Enabled() {
			t.Errorf("missing enabled item %q", label)
		}
	}
	for _, label := range []string{"Status: Ready", "Status: Creating", "Age: Not reported"} {
		if item := menu.FindByLabel(label); item == nil || item.Enabled() {
			t.Errorf("%q must be a disabled row", label)
		}
	}
}

func TestClosingTheWindowUsesTheSavedChoice(t *testing.T) {
	app := &App{}
	app.SetKeepRunningInMenuBar(false, false)
	if app.windowClose.action() != windowCloseAsk {
		t.Fatal("an unanswered false must ask")
	}
	app.SetKeepRunningInMenuBar(true, true)
	if app.windowClose.action() != windowCloseKeepRunning {
		t.Fatal("keep running was not stored")
	}
	app.SetKeepRunningInMenuBar(false, true)
	if app.windowClose.action() != windowCloseQuit {
		t.Fatal("quit was not stored")
	}
}

func TestShowMainWindowReportsAMissingWindow(t *testing.T) {
	if err := (&App{}).ShowMainWindow(); err == nil {
		t.Fatal("a missing window must be reported")
	}
	shown := false
	if err := (&App{showMainWindow: func() { shown = true }}).ShowMainWindow(); err != nil || !shown {
		t.Fatalf("shown = %v, err = %v", shown, err)
	}
}

type recordingMenuBar struct {
	shown []MenuBarRooms
}

func (menuBar *recordingMenuBar) ShowRooms(rooms MenuBarRooms) {
	menuBar.shown = append(menuBar.shown, rooms)
}

func TestMenuBarPlayhouses(t *testing.T) {
	for _, test := range []struct {
		rooms  MenuBarRooms
		labels []string
	}{
		{MenuBarRooms{}, []string{"Playhouses not loaded yet"}},
		{MenuBarRooms{PlayhousesLoaded: true}, []string{"No playhouses"}},
		{MenuBarRooms{Playhouse: "ph", Playhouses: []string{"other", "ph"}, PlayhousesLoaded: true}, []string{"other", "ph"}},
	} {
		row := describeMenuBarBody(test.rooms)[0]
		if got := labelsOf(row.Submenu); !reflect.DeepEqual(got, test.labels) {
			t.Fatalf("labels = %q, want %q", got, test.labels)
		}
		for _, item := range row.Submenu {
			if !test.rooms.PlayhousesLoaded || len(test.rooms.Playhouses) == 0 {
				if item.Request != nil {
					t.Fatal("placeholder must be disabled")
				}
				continue
			}
			if item.Checked != (item.Label == test.rooms.Playhouse) {
				t.Fatalf("wrong checkmark on %q", item.Label)
			}
			if *item.Request != (menuBarRequest{Action: menuBarSwitchPlayhouse, Playhouse: item.Label}) {
				t.Fatalf("wrong request: %+v", item.Request)
			}
		}
	}
}

func TestMenuBarRendersCurrentPlayhouseCheckedWithoutRadioItems(t *testing.T) {
	menu := application.NewMenu()
	defer menu.Destroy()
	renderMenuBar(menu, describeMenuBarBody(MenuBarRooms{Playhouse: "ph", Playhouses: []string{"ph", "other"}, PlayhousesLoaded: true}), func(menuBarRequest) {})
	for _, slug := range []string{"ph", "other"} {
		item := menu.FindByLabel(slug)
		if item == nil || !item.Enabled() || item.IsRadio() || item.IsCheckbox() || item.Checked() != (slug == "ph") {
			t.Fatalf("wrong playhouse row for %s", slug)
		}
	}
}

func TestMenuBarHeaderShowsAccountScopeAndTailscale(t *testing.T) {
	signedIn := MenuBarRooms{SignedIn: true, Account: "sem@example.com", Context: "prod", Organisation: "avisi", UsesTailscale: true}
	cases := []struct {
		name      string
		rooms     MenuBarRooms
		tailscale tailscaleReading
		want      []string
	}{
		{"signed in", signedIn, tailscaleReading{State: local.TailscaleConnected, Reported: true},
			[]string{"Signed in as sem@example.com", "prod · avisi", "Tailscale: Connected", "---"}},
		{"signed out and blank scope", MenuBarRooms{}, tailscaleReading{},
			[]string{"Not signed in", "Not reported · Not reported", "---"}},
		{"signed in without an email", MenuBarRooms{SignedIn: true, Context: "prod"}, tailscaleReading{},
			[]string{"Signed in as Not reported", "prod · Not reported", "---"}},
		{"tailscale unread", signedIn, tailscaleReading{},
			[]string{"Signed in as sem@example.com", "prod · avisi", "Tailscale: Not reported", "---"}},
		{"tailscale state unknown", signedIn, tailscaleReading{State: local.TailscaleUnknown, Reported: true},
			[]string{"Signed in as sem@example.com", "prod · avisi", "Tailscale: Not reported", "---"}},
	}
	for _, test := range cases {
		t.Run(test.name, func(t *testing.T) {
			got := labelsOf(describeMenuBar(test.rooms, test.tailscale))
			if !reflect.DeepEqual(got[:len(test.want)], test.want) {
				t.Fatalf("header = %q, want %q", got[:len(test.want)], test.want)
			}
		})
	}
}

func TestTailscaleLabelsEachState(t *testing.T) {
	want := map[local.TailscaleState]string{
		local.TailscaleConnected:          "Connected",
		local.TailscaleLoggedOut:          "Not logged in",
		local.TailscaleTurnedOff:          "Turned off",
		local.TailscaleWaitingForApproval: "Waiting for approval",
	}
	for state, label := range want {
		if got := tailscaleLabel(tailscaleReading{State: state, Reported: true}); got != label {
			t.Errorf("%s = %q, want %q", state, got, label)
		}
	}
}
