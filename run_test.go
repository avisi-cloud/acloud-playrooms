//go:build gui

package gui

import "testing"

type fakeMinimisedWindow struct {
	minimised   bool
	unminimised int
}

func (window *fakeMinimisedWindow) IsMinimised() bool { return window.minimised }
func (window *fakeMinimisedWindow) UnMinimise()       { window.unminimised++ }

func TestRestoreMainWindowUnminimisesAMinimisedWindow(t *testing.T) {
	window := &fakeMinimisedWindow{minimised: true}
	restoreMainWindow(window)
	if window.unminimised != 1 {
		t.Fatalf("unminimised: %d", window.unminimised)
	}
}

func TestRestoreMainWindowKeepsFullScreen(t *testing.T) {
	// A full screen window is not minimised, and the fake has no way to leave full screen.
	window := &fakeMinimisedWindow{}
	restoreMainWindow(window)
	if window.unminimised != 0 {
		t.Fatal("a window that is not minimised was changed")
	}
}
