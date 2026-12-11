//go:build gui

package gui

import (
	"fmt"
	"strings"
	"testing"
	"time"
)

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
	clock := &mainWindowStartClock{}
	return newMainWindowStart(arguments, func() { shows++ }, clock.after, func(string) {}), &shows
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

// mainWindowStartClock runs scheduled callbacks without sleeping or starting goroutines.
type mainWindowStartClock struct {
	now    time.Duration
	timers []*mainWindowStartTimer
}

type mainWindowStartTimer struct {
	at        time.Duration
	callback  func()
	cancelled bool
}

func (clock *mainWindowStartClock) after(delay time.Duration, callback func()) func() {
	timer := &mainWindowStartTimer{at: clock.now + delay, callback: callback}
	clock.timers = append(clock.timers, timer)
	return func() { timer.cancelled = true }
}

func (clock *mainWindowStartClock) advance(duration time.Duration) {
	until := clock.now + duration
	for {
		var next *mainWindowStartTimer
		for _, timer := range clock.timers {
			if !timer.cancelled && timer.at <= until && (next == nil || timer.at < next.at) {
				next = timer
			}
		}
		if next == nil {
			break
		}
		clock.now = next.at
		next.cancelled = true
		next.callback()
	}
	clock.now = until
}

func TestMainWindowStartFallsBackWhenASignalNeverArrives(t *testing.T) {
	cases := []struct {
		name          string
		pageLoaded    bool
		launchChecked bool
		deadline      time.Duration
		logContains   string
	}{
		{"launch check missing", true, false, loginLaunchCheckTimeout, "Login-launch check did not answer"},
		{"page load missing or failed", false, true, firstPageLoadTimeout, "First page load did not finish"},
		{"both missing", false, false, firstPageLoadTimeout, "First page load did not finish"},
	}
	for _, test := range cases {
		t.Run(test.name, func(t *testing.T) {
			clock := &mainWindowStartClock{}
			shows := 0
			var messages []string
			start := newMainWindowStart(nil, func() { shows++ }, clock.after, func(message string) { messages = append(messages, message) })
			if test.launchChecked {
				start.loginItemLaunchChecked(false)
			}
			if test.pageLoaded {
				start.firstPageLoaded()
			}
			clock.advance(test.deadline - time.Nanosecond)
			if shows != 0 || len(messages) != 0 {
				t.Fatal("fallback ran before its deadline")
			}
			clock.advance(time.Nanosecond)
			if shows != 1 || len(messages) != 1 || !strings.Contains(messages[0], test.logContains) {
				t.Fatalf("shows = %d, messages = %v", shows, messages)
			}
			// Late login confirmation must not undo the visible fallback or cause another show.
			start.loginItemLaunchChecked(true)
			start.firstPageLoaded()
			clock.advance(time.Minute)
			if shows != 1 || len(messages) != 1 {
				t.Fatalf("late signals: shows = %d, messages = %v", shows, messages)
			}
		})
	}
}

func TestMainWindowStartLoginCheckDeadlineStartsAfterPageLoad(t *testing.T) {
	clock := &mainWindowStartClock{}
	shows := 0
	start := newMainWindowStart(nil, func() { shows++ }, clock.after, func(string) {})
	clock.advance(firstPageLoadTimeout - time.Second)
	start.firstPageLoaded()
	clock.advance(loginLaunchCheckTimeout - time.Nanosecond)
	if shows != 0 {
		t.Fatal("page deadline still ran, or login deadline ran too early")
	}
	clock.advance(time.Nanosecond)
	if shows != 1 {
		t.Fatalf("shows: %d", shows)
	}
}

func TestMainWindowStartCancelsFallbacksAfterADecision(t *testing.T) {
	for _, reason := range []string{"normal launch", "Apple Event", "argument"} {
		for _, pageLoaded := range []bool{false, true} {
			t.Run(fmt.Sprintf("%s/pageLoaded=%t", reason, pageLoaded), func(t *testing.T) {
				clock := &mainWindowStartClock{}
				shows := 0
				var messages []string
				var arguments []string
				if reason == "argument" {
					arguments = []string{launchedAtLoginArgument}
				}
				start := newMainWindowStart(arguments, func() { shows++ }, clock.after, func(message string) { messages = append(messages, message) })
				if pageLoaded {
					start.firstPageLoaded()
				}
				start.loginItemLaunchChecked(reason == "Apple Event")
				if reason == "normal launch" {
					start.firstPageLoaded()
				}
				clock.advance(time.Minute)
				want := 0
				if reason == "normal launch" {
					want = 1
				}
				if shows != want || len(messages) != 0 {
					t.Fatalf("shows = %d, messages = %v", shows, messages)
				}
				for _, timer := range clock.timers {
					if !timer.cancelled {
						t.Fatal("startup timer still active after decision")
					}
					// Stop may race with an already dispatched callback.
					timer.callback()
				}
				if shows != want || len(messages) != 0 {
					t.Fatal("a cancelled callback changed the startup decision")
				}
			})
		}
	}
}

func TestMainWindowStartLoginArgumentNeedsNeitherSignal(t *testing.T) {
	clock := &mainWindowStartClock{}
	newMainWindowStart([]string{launchedAtLoginArgument}, func() { t.Fatal("login launch showed the window") }, clock.after, func(string) { t.Fatal("confirmed login launch logged a fallback") })
	clock.advance(time.Minute)
}

func TestLoginLaunchHidesTheDockIconOnce(t *testing.T) {
	hides := 0
	clock := &mainWindowStartClock{}
	start := newMainWindowStart([]string{launchedAtLoginArgument}, func() { t.Fatal("login launch showed the window") }, clock.after, func(string) {})
	start.hideAtLoginLaunch = func() { hides++ }
	start.firstPageLoaded()
	start.loginItemLaunchChecked(true)
	start.firstPageLoaded()
	if hides != 1 {
		t.Fatalf("hides: %d", hides)
	}
}

func TestNormalLaunchKeepsTheDockIcon(t *testing.T) {
	clock := &mainWindowStartClock{}
	shows := 0
	start := newMainWindowStart(nil, func() { shows++ }, clock.after, func(string) {})
	start.hideAtLoginLaunch = func() { t.Fatal("a normal launch hid the Dock icon") }
	start.firstPageLoaded()
	start.loginItemLaunchChecked(false)
	if shows != 1 {
		t.Fatalf("shows: %d", shows)
	}
}

func TestSMAppServiceLaunchHidesTheDockIcon(t *testing.T) {
	hides := 0
	clock := &mainWindowStartClock{}
	start := newMainWindowStart(nil, func() { t.Fatal("login launch showed the window") }, clock.after, func(string) {})
	start.hideAtLoginLaunch = func() { hides++ }
	start.firstPageLoaded()
	start.loginItemLaunchChecked(true)
	if hides != 1 {
		t.Fatalf("hides: %d", hides)
	}
}
