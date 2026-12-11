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
	badgeCount int
}

// hide and show must run off the main thread because Wails' Dock service waits for it.
func (state *dockWindowState) hide(dock desktopDock, hideWindow func()) {
	state.lock.Lock()
	defer state.lock.Unlock()
	hideWindow()
	if !state.hidden {
		dock.HideAppIcon()
		state.hidden = true
	}
}

func (state *dockWindowState) show(dock desktopDock, showWindow func()) error {
	state.lock.Lock()
	defer state.lock.Unlock()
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
