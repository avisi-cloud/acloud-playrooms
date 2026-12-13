//go:build gui

package gui

import (
	"fmt"
	"strconv"
	"sync"
)

type dockWindowState struct {
	lock       sync.Mutex
	hidden     bool
	shows      uint64
	badgeCount int
}

// requestHide notes how many shows happened so far. Call it where the hide is requested, before
// handing hide to a goroutine, so hide can tell that a show came after the request.
func (state *dockWindowState) requestHide() uint64 {
	state.lock.Lock()
	defer state.lock.Unlock()
	return state.shows
}

// hide and show must run off the main thread because Wails' Dock service waits for it.
// A hide requested before the latest show is stale and does nothing, so a show always wins.
func (state *dockWindowState) hide(dock desktopDock, requested uint64, hideWindow func()) {
	state.lock.Lock()
	defer state.lock.Unlock()
	if requested != state.shows {
		return
	}
	hideWindow()
	if !state.hidden {
		dock.HideAppIcon()
		state.hidden = true
	}
}

func (state *dockWindowState) show(dock desktopDock, showWindow func()) error {
	state.lock.Lock()
	defer state.lock.Unlock()
	state.shows++
	var badgeError error
	if state.hidden {
		dock.ShowAppIcon()
		state.hidden = false
		badgeError = state.applyBadge(dock)
	}
	showWindow()
	return badgeError
}

func (state *dockWindowState) setBadge(dock desktopDock, count int) error {
	state.lock.Lock()
	defer state.lock.Unlock()
	if count < 0 {
		return fmt.Errorf("Dock badge count cannot be negative")
	}
	if dock == nil {
		return fmt.Errorf("Dock badge is unavailable")
	}
	state.badgeCount = count
	if state.hidden {
		return nil
	}
	return state.applyBadge(dock)
}

func (state *dockWindowState) applyBadge(dock desktopDock) error {
	if state.badgeCount == 0 {
		return dock.RemoveBadge()
	}
	return dock.SetBadge(strconv.Itoa(state.badgeCount))
}
