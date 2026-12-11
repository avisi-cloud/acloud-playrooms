//go:build gui

package gui

import "testing"

func TestWasLaunchedAtLogin(t *testing.T) {
	cases := []struct {
		name                string
		arguments           []string
		launchedAsLoginItem bool
		want                bool
	}{
		{"LaunchAgent argument", []string{launchedAtLoginArgument}, false, true},
		{"SMAppService Apple Event", nil, true, true},
		{"normal launch", nil, false, false},
		{"other arguments", []string{"-NSDocumentRevisionsDebugMode", "YES"}, false, false},
	}
	for _, test := range cases {
		t.Run(test.name, func(t *testing.T) {
			if got := wasLaunchedAtLogin(test.arguments, test.launchedAsLoginItem); got != test.want {
				t.Fatalf("got %v, want %v", got, test.want)
			}
		})
	}
}

func newCountingMainWindowStart(arguments []string) (*mainWindowStart, *int) {
	shows := 0
	return &mainWindowStart{arguments: arguments, showMainWindow: func() { shows++ }}, &shows
}

func TestMainWindowStartWaitsForThePageAndTheLaunchCheck(t *testing.T) {
	t.Run("page first", func(t *testing.T) {
		start, shows := newCountingMainWindowStart(nil)
		start.firstPageLoaded()
		if *shows != 0 {
			t.Fatal("shown before the launch check")
		}
		start.loginItemLaunchChecked(false)
		if *shows != 1 {
			t.Fatalf("shows: %d", *shows)
		}
	})
	t.Run("launch check first", func(t *testing.T) {
		start, shows := newCountingMainWindowStart(nil)
		start.loginItemLaunchChecked(false)
		if *shows != 0 {
			t.Fatal("shown before the page loaded")
		}
		start.firstPageLoaded()
		if *shows != 1 {
			t.Fatalf("shows: %d", *shows)
		}
	})
}

func TestMainWindowStartStaysHiddenAtLogin(t *testing.T) {
	for name, start := range map[string]func() (*mainWindowStart, *int){
		"Apple Event": func() (*mainWindowStart, *int) {
			start, shows := newCountingMainWindowStart(nil)
			start.loginItemLaunchChecked(true)
			return start, shows
		},
		"argument": func() (*mainWindowStart, *int) {
			start, shows := newCountingMainWindowStart([]string{launchedAtLoginArgument})
			start.loginItemLaunchChecked(false)
			return start, shows
		},
	} {
		t.Run(name, func(t *testing.T) {
			start, shows := start()
			start.firstPageLoaded()
			if *shows != 0 {
				t.Fatalf("shows: %d", *shows)
			}
		})
	}
}

func TestMainWindowStartShowsTheWindowOnce(t *testing.T) {
	start, shows := newCountingMainWindowStart(nil)
	start.loginItemLaunchChecked(false)
	start.firstPageLoaded()
	start.firstPageLoaded()
	start.loginItemLaunchChecked(false)
	if *shows != 1 {
		t.Fatalf("shows: %d", *shows)
	}
}
