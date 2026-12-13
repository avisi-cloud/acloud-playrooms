//go:build gui

package gui

import (
	"errors"
	"slices"
	"sync"
	"testing"
)

func TestDockWindowRestoresBadgeBeforeShowingWindow(t *testing.T) {
	for _, count := range []int{0, 3} {
		dock := &fakeDesktopDock{}
		app := &App{dock: dock}
		if err := app.SetDockBadge(count); err != nil {
			t.Fatal(err)
		}
		dock.calls = nil
		app.dockWindow.hide(dock, app.dockWindow.requestHide(), func() { dock.calls = append(dock.calls, "hide window") })
		if err := app.dockWindow.show(dock, func() { dock.calls = append(dock.calls, "show window") }); err != nil {
			t.Fatal(err)
		}
		badgeCall := "clear badge"
		if count == 3 {
			badgeCall = "badge:3"
		}
		want := []string{"hide window", "hide icon", "show icon", badgeCall, "show window"}
		if !slices.Equal(dock.calls, want) {
			t.Fatalf("count=%d: calls=%v, want %v", count, dock.calls, want)
		}
	}
}

func TestDockWindowRemembersLatestBadgeWhileHidden(t *testing.T) {
	for _, count := range []int{0, 7} {
		dock := &fakeDesktopDock{}
		app := &App{dock: dock}
		if err := app.SetDockBadge(3); err != nil {
			t.Fatal(err)
		}
		app.dockWindow.hide(dock, app.dockWindow.requestHide(), func() {})
		dock.calls = nil
		dock.failure = errors.New("badges fail while hidden")
		for _, nextCount := range []int{5, count} {
			if err := app.SetDockBadge(nextCount); err != nil {
				t.Fatal(err)
			}
		}
		if len(dock.calls) != 0 {
			t.Fatalf("updated native badge while hidden: %v", dock.calls)
		}
		dock.failure = nil
		if err := app.dockWindow.show(dock, func() {}); err != nil {
			t.Fatal(err)
		}
		want := ""
		if count == 7 {
			want = "7"
		}
		if dock.badge != want {
			t.Fatalf("count=%d: restored badge=%q, want %q", count, dock.badge, want)
		}
	}
}

func TestDockWindowDoesNotSwitchPolicyWhenAlreadyVisible(t *testing.T) {
	dock := &fakeDesktopDock{badge: "3"}
	state := &dockWindowState{}
	for range 2 {
		if err := state.show(dock, func() { dock.calls = append(dock.calls, "show window") }); err != nil {
			t.Fatal(err)
		}
	}
	if !slices.Equal(dock.calls, []string{"show window", "show window"}) || dock.badge != "3" {
		t.Fatalf("unnecessary policy switch: calls=%v badge=%q", dock.calls, dock.badge)
	}
}

func TestDockWindowStillShowsWindowWhenBadgeFails(t *testing.T) {
	dock := &fakeDesktopDock{failure: errors.New("badge unavailable")}
	state := &dockWindowState{}
	state.hide(dock, state.requestHide(), func() {})
	shown := false
	err := state.show(dock, func() { shown = true })
	if !errors.Is(err, dock.failure) || !shown || state.hidden {
		t.Fatalf("error=%v shown=%v hidden=%v", err, shown, state.hidden)
	}
}

func TestDockWindowInvalidBadgeDoesNotReplaceRememberedCount(t *testing.T) {
	dock := &fakeDesktopDock{}
	app := &App{dock: dock}
	if err := app.SetDockBadge(3); err != nil {
		t.Fatal(err)
	}
	app.dockWindow.hide(dock, app.dockWindow.requestHide(), func() {})
	if err := app.SetDockBadge(-1); err == nil {
		t.Fatal("accepted negative badge while hidden")
	}
	if err := app.dockWindow.show(dock, func() {}); err != nil || dock.badge != "3" {
		t.Fatalf("badge=%q error=%v", dock.badge, err)
	}
	if err := (&App{}).SetDockBadge(1); err == nil {
		t.Fatal("accepted badge without a Dock service")
	}
}

func TestDockWindowSerializesWindowAndBadgeChanges(t *testing.T) {
	dock := &fakeDesktopDock{}
	app := &App{dock: dock}
	var changes sync.WaitGroup
	for range 20 {
		changes.Go(func() { app.dockWindow.hide(dock, app.dockWindow.requestHide(), func() {}) })
		changes.Go(func() {
			if err := app.dockWindow.show(dock, func() {}); err != nil {
				t.Error(err)
			}
		})
		changes.Go(func() {
			if err := app.SetDockBadge(3); err != nil {
				t.Error(err)
			}
		})
	}
	changes.Wait()
	if err := app.dockWindow.show(dock, func() {}); err != nil || dock.badge != "3" {
		t.Fatalf("badge=%q error=%v", dock.badge, err)
	}
}

func TestDockWindowLateHideAfterShowKeepsIcon(t *testing.T) {
	dock := &fakeDesktopDock{}
	state := &dockWindowState{}
	requested := state.requestHide()
	if err := state.show(dock, func() { dock.calls = append(dock.calls, "show window") }); err != nil {
		t.Fatal(err)
	}
	state.hide(dock, requested, func() { dock.calls = append(dock.calls, "hide window") })
	if !slices.Equal(dock.calls, []string{"show window"}) || state.hidden {
		t.Fatalf("stale hide ran: calls=%v hidden=%v", dock.calls, state.hidden)
	}
}

func TestDockWindowLateHideAfterHiddenShowKeepsIcon(t *testing.T) {
	dock := &fakeDesktopDock{}
	state := &dockWindowState{}
	state.hide(dock, state.requestHide(), func() {})
	requested := state.requestHide()
	if err := state.show(dock, func() {}); err != nil {
		t.Fatal(err)
	}
	dock.calls = nil
	state.hide(dock, requested, func() { dock.calls = append(dock.calls, "hide window") })
	if len(dock.calls) != 0 || state.hidden {
		t.Fatalf("stale hide ran: calls=%v hidden=%v", dock.calls, state.hidden)
	}
}

func TestDockWindowHideAfterShowRequestedLaterStillHides(t *testing.T) {
	dock := &fakeDesktopDock{}
	state := &dockWindowState{}
	if err := state.show(dock, func() {}); err != nil {
		t.Fatal(err)
	}
	state.hide(dock, state.requestHide(), func() { dock.calls = append(dock.calls, "hide window") })
	if !slices.Equal(dock.calls, []string{"hide window", "hide icon"}) || !state.hidden {
		t.Fatalf("close-hide failed: calls=%v hidden=%v", dock.calls, state.hidden)
	}
}
