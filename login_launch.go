//go:build gui

package gui

import (
	"os"
	"slices"
	"sync"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

// launchedAtLoginArgument marks a LaunchAgent start (macOS 12 and dev builds); SMAppService cannot pass arguments.
const launchedAtLoginArgument = "--launched-at-login"

// wasLaunchedAtLogin covers both login item kinds: the LaunchAgent argument and the SMAppService launch Apple Event.
func wasLaunchedAtLogin(arguments []string, launchedAsLoginItem bool) bool {
	return launchedAsLoginItem || slices.Contains(arguments, launchedAtLoginArgument)
}

// mainWindowStart waits for the first page load and the launch check, which can arrive in either order.
type mainWindowStart struct {
	lock                sync.Mutex
	arguments           []string
	showMainWindow      func()
	pageLoaded          bool
	launchChecked       bool
	launchedAsLoginItem bool
	decided             bool
}

func (start *mainWindowStart) firstPageLoaded() {
	start.lock.Lock()
	start.pageLoaded = true
	show := start.decideOnce()
	start.lock.Unlock()
	if show {
		start.showMainWindow()
	}
}

func (start *mainWindowStart) loginItemLaunchChecked(launchedAsLoginItem bool) {
	start.lock.Lock()
	start.launchChecked = true
	start.launchedAsLoginItem = launchedAsLoginItem
	show := start.decideOnce()
	start.lock.Unlock()
	if show {
		start.showMainWindow()
	}
}

// decideOnce keeps a later page reload from showing a window the user left hidden.
func (start *mainWindowStart) decideOnce() bool {
	if start.decided || !start.pageLoaded || !start.launchChecked {
		return false
	}
	start.decided = true
	return !wasLaunchedAtLogin(start.arguments, start.launchedAsLoginItem)
}

// onLoginItemLaunchChecked receives the result of the launch Apple Event check.
var onLoginItemLaunchChecked = func(bool) {}

// startMainWindowUnlessLaunchedAtLogin replaces Wails' show after the first page load, so a login launch stays in the menu bar.
func startMainWindowUnlessLaunchedAtLogin(window *application.WebviewWindow) {
	start := &mainWindowStart{arguments: os.Args[1:], showMainWindow: func() { window.Show() }}
	// The check runs on the main thread inside AppKit's launch; showing from there would block it.
	onLoginItemLaunchChecked = func(launchedAsLoginItem bool) { go start.loginItemLaunchChecked(launchedAsLoginItem) }
	window.OnWindowEvent(events.Mac.WebViewDidFinishNavigation, func(_ *application.WindowEvent) {
		start.firstPageLoaded()
	})
	watchForLoginItemLaunch()
}
