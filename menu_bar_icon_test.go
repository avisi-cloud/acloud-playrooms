//go:build gui

package gui

import (
	"bytes"
	"image/png"
	"testing"

	"github.com/wailsapp/wails/v3/pkg/application"
)

func TestDescribeMenuBarIcon(t *testing.T) {
	owned := func(status MenuBarRoomStatus) MenuBarRoom { return MenuBarRoom{Mine: true, Status: status} }
	for _, test := range []struct {
		name  string
		rooms []MenuBarRoom
		want  menuBarIconState
	}{
		{"empty", nil, menuBarIconNormal},
		{"ready and stopped", []MenuBarRoom{owned(MenuBarRoomReady), owned(MenuBarRoomStopped)}, menuBarIconNormal},
		{"creating", []MenuBarRoom{owned(MenuBarRoomCreating)}, menuBarIconBusy},
		{"starting", []MenuBarRoom{owned(MenuBarRoomStarting)}, menuBarIconBusy},
		{"deleting", []MenuBarRoom{owned(MenuBarRoomDeleting)}, menuBarIconBusy},
		{"stopping task", []MenuBarRoom{{Mine: true, Status: MenuBarRoomReady, PendingOperation: "Stopping"}}, menuBarIconBusy},
		{"busy beats idle", []MenuBarRoom{owned(MenuBarRoomStopped), owned(MenuBarRoomCreating)}, menuBarIconBusy},
		{"failed", []MenuBarRoom{owned(MenuBarRoomFailed)}, menuBarIconFailed},
		{"failed beats busy", []MenuBarRoom{owned(MenuBarRoomCreating), owned(MenuBarRoomFailed)}, menuBarIconFailed},
		{"busy after failed", []MenuBarRoom{owned(MenuBarRoomFailed), owned(MenuBarRoomCreating)}, menuBarIconFailed},
		{"failed with task", []MenuBarRoom{{Mine: true, Status: MenuBarRoomFailed, PendingOperation: "Starting"}}, menuBarIconFailed},
		{"unowned failed and busy", []MenuBarRoom{{Status: MenuBarRoomFailed}, {Status: MenuBarRoomCreating}, {Status: MenuBarRoomReady, PendingOperation: "Stopping"}}, menuBarIconNormal},
		{"unowned failure does not hide own task", []MenuBarRoom{{Status: MenuBarRoomFailed}, owned(MenuBarRoomStarting)}, menuBarIconBusy},
		{"no host and unknown", []MenuBarRoom{owned(MenuBarRoomNoHost), owned(MenuBarRoomUnknown)}, menuBarIconNormal},
	} {
		t.Run(test.name, func(t *testing.T) {
			rooms := MenuBarRooms{SignedIn: true, Playhouse: "ph", Loaded: true, Rooms: test.rooms}
			if got := describeMenuBarIcon(rooms); got != test.want {
				t.Fatalf("got %s, want %s", got, test.want)
			}
		})
	}
	for _, test := range []struct {
		name  string
		rooms MenuBarRooms
	}{
		{"not loaded", MenuBarRooms{SignedIn: true, Playhouse: "ph", Rooms: []MenuBarRoom{owned(MenuBarRoomFailed)}}},
		{"no playhouse", MenuBarRooms{SignedIn: true, Loaded: true, Rooms: []MenuBarRoom{owned(MenuBarRoomFailed)}}},
		{"signed out", MenuBarRooms{Playhouse: "ph", Loaded: true, Rooms: []MenuBarRoom{owned(MenuBarRoomFailed)}}},
	} {
		t.Run(test.name, func(t *testing.T) {
			if got := describeMenuBarIcon(test.rooms); got != menuBarIconNormal {
				t.Fatalf("got %s, want normal", got)
			}
		})
	}
}

type recordingMenuBarTray struct{ icons [][]byte }

func (tray *recordingMenuBarTray) SetTemplateIcon(icon []byte) *application.SystemTray {
	tray.icons = append(tray.icons, icon)
	return nil
}

func TestShowRoomsChangesTemplateIconOnlyWhenStateChanges(t *testing.T) {
	tray := &recordingMenuBarTray{}
	bar := &menuBar{tray: tray, menu: application.NewMenu()}
	bar.poller = newTailscalePoller(bar.showTailscale)
	bar.updateIcon()
	rooms := MenuBarRooms{SignedIn: true, Playhouse: "ph", Loaded: true}
	bar.ShowRooms(rooms)
	rooms.Rooms = []MenuBarRoom{{Name: "mine", Mine: true, Status: MenuBarRoomStarting}}
	bar.ShowRooms(rooms)
	rooms.Rooms[0].AgeLabel = "1h"
	bar.ShowRooms(rooms)
	rooms.Rooms[0].Status = MenuBarRoomFailed
	bar.ShowRooms(rooms)
	bar.ShowRooms(rooms)
	rooms.Loaded = false
	bar.ShowRooms(rooms)
	rooms.Playhouse = ""
	bar.ShowRooms(rooms)
	want := [][]byte{menuBarIcon, menuBarIconBusyImage, menuBarIconFailedImage, menuBarIcon}
	if len(tray.icons) != len(want) {
		t.Fatalf("icon calls = %d, want %d", len(tray.icons), len(want))
	}
	for i, icon := range want {
		if !bytes.Equal(tray.icons[i], icon) {
			t.Errorf("wrong template icon at call %d", i)
		}
	}
}

func TestMenuBarIconVariantsAreBlackAlphaAtTheOriginalSize(t *testing.T) {
	original, err := png.Decode(bytes.NewReader(menuBarIcon))
	if err != nil {
		t.Fatal(err)
	}
	for _, icon := range [][]byte{menuBarIconBusyImage, menuBarIconFailedImage} {
		decoded, err := png.Decode(bytes.NewReader(icon))
		if err != nil {
			t.Fatal(err)
		}
		if decoded.Bounds() != original.Bounds() {
			t.Fatal("template icon size differs from original")
		}
		visible, transparent := false, false
		for y := decoded.Bounds().Min.Y; y < decoded.Bounds().Max.Y; y++ {
			for x := decoded.Bounds().Min.X; x < decoded.Bounds().Max.X; x++ {
				r, g, b, a := decoded.At(x, y).RGBA()
				if r != 0 || g != 0 || b != 0 {
					t.Fatal("template contains colour")
				}
				visible = visible || a > 0
				transparent = transparent || a == 0
			}
		}
		if !visible || !transparent {
			t.Fatal("template must have both visible and transparent pixels")
		}
	}
	if bytes.Equal(menuBarIconBusyImage, menuBarIconFailedImage) {
		t.Fatal("busy and failed must differ")
	}
}
