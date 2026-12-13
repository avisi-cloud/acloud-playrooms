//go:build gui

package gui

import (
	"log"
	"os"
	"slices"
	"sync"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

// launchedAtLoginArgument marks a LaunchAgent start (macOS 12 and dev builds); SMAppService cannot pass arguments.
const launchedAtLoginArgument = "--launched-at-login"

// wasLaunchedAtLogin covers both login item kinds: the LaunchAgent argument and the SMAppService launch Apple Event.
func wasLaunchedAtLogin(arguments []string, launchedAsLoginItem bool) bool {
	return launchedAsLoginItem || slices.Contains(arguments, launchedAtLoginArgument)
}

const (
	firstPageLoadTimeout    = 5 * time.Second
	loginLaunchCheckTimeout = 2 * time.Second
)

// mainWindowStart bounds the wait so a missing startup signal cannot leave the app invisible.
type mainWindowStart struct {
	lock                sync.Mutex
	arguments           []string
	showMainWindow      func()
	pageLoaded          bool
	launchChecked       bool
	launchedAsLoginItem bool
	decided             bool
	after               func(time.Duration, func()) func()
	logFallback         func(string)
	hideAtLoginLaunch   func()
	cancelPageWait      func()
	cancelLaunchWait    func()
}

func newMainWindowStart(arguments []string, show func(), after func(time.Duration, func()) func(), logFallback func(string)) *mainWindowStart {
	start := &mainWindowStart{arguments: arguments, showMainWindow: show, after: after, logFallback: logFallback}
	start.lock.Lock()
	start.cancelPageWait = after(firstPageLoadTimeout, start.pageLoadTimedOut)
	start.lock.Unlock()
	return start
}

func (start *mainWindowStart) firstPageLoaded() {
	start.lock.Lock()
	if !start.pageLoaded && !start.decided {
		start.pageLoaded = true
		start.cancelPageWait()
		if !start.launchChecked {
			start.cancelLaunchWait = start.after(loginLaunchCheckTimeout, start.launchCheckTimedOut)
		}
	}
	show := start.decideOnce(false, "")
	start.lock.Unlock()
	if show {
		start.showMainWindow()
	}
}

func (start *mainWindowStart) loginItemLaunchChecked(launchedAsLoginItem bool) {
	start.lock.Lock()
	if !start.launchChecked && !start.decided {
		start.launchChecked = true
		start.launchedAsLoginItem = launchedAsLoginItem
	}
	show := start.decideOnce(false, "")
	start.lock.Unlock()
	if show {
		start.showMainWindow()
	}
}

func (start *mainWindowStart) pageLoadTimedOut() {
	start.lock.Lock()
	show := start.decideOnce(true, "First page load did not finish within 5 seconds; showing the main window")
	start.lock.Unlock()
	if show {
		start.showMainWindow()
	}
}

func (start *mainWindowStart) launchCheckTimedOut() {
	start.lock.Lock()
	show := start.decideOnce(true, "Login-launch check did not answer within 2 seconds after the first page load; showing the main window")
	start.lock.Unlock()
	if show {
		start.showMainWindow()
	}
}

// decideOnce keeps late signals and page reloads from showing a window the user left hidden.
func (start *mainWindowStart) decideOnce(timedOut bool, message string) bool {
	if start.decided {
		return false
	}
	loginLaunch := wasLaunchedAtLogin(start.arguments, start.launchedAsLoginItem)
	if !loginLaunch && !timedOut && (!start.pageLoaded || !start.launchChecked) {
		return false
	}
	start.decided = true
	start.cancelPageWait()
	if start.cancelLaunchWait != nil {
		start.cancelLaunchWait()
	}
	if loginLaunch {
		if start.hideAtLoginLaunch != nil {
			start.hideAtLoginLaunch()
		}
		return false
	}
	if timedOut {
		start.logFallback(message)
	}
	return true
}

// onLoginItemLaunchChecked receives the result of the launch Apple Event check.
var onLoginItemLaunchChecked = func(bool) {}

// startMainWindowUnlessLaunchedAtLogin replaces Wails' show after the first page load, so a login launch stays in the menu bar.
// hideApp runs once for a login launch, under the start's lock, so it must return at once and do its work off the main thread.
func startMainWindowUnlessLaunchedAtLogin(window *application.WebviewWindow, hideApp func()) {
	start := newMainWindowStart(os.Args[1:], func() { window.Show() }, func(delay time.Duration, callback func()) func() {
		timer := time.AfterFunc(delay, callback)
		return func() { timer.Stop() }
	}, func(message string) { log.Print(message) })
	start.hideAtLoginLaunch = hideApp
	// The check runs on the main thread inside AppKit's launch; showing from there would block it.
	onLoginItemLaunchChecked = func(launchedAsLoginItem bool) { go start.loginItemLaunchChecked(launchedAsLoginItem) }
	window.OnWindowEvent(events.Mac.WebViewDidFinishNavigation, func(_ *application.WindowEvent) {
		start.firstPageLoaded()
	})
	watchForLoginItemLaunch()
}
