//go:build gui

package gui

import (
	"crypto/sha256"
	"encoding/hex"
	"log"
	"os"
	"path/filepath"
	"strings"
	"sync"

	"github.com/wailsapp/wails/v3/pkg/application"
)

const singleInstanceIDPrefix = "nl.avisi.acloud-playrooms."

// singleInstanceOptions stops a second copy of the same executable, such as the one the LaunchAgent starts when Open at login is turned on.
func singleInstanceOptions(window *secondLaunchWindow) *application.SingleInstanceOptions {
	executable, err := os.Executable()
	if err == nil {
		executable, err = filepath.EvalSymlinks(executable)
	}
	if err != nil {
		log.Printf("Single instance guard off: could not resolve the executable: %v", err)
		return nil
	}
	return &application.SingleInstanceOptions{
		UniqueID:               singleInstanceID(executable),
		OnSecondInstanceLaunch: window.handleSecondLaunch,
	}
}

// singleInstanceID is per executable, so a dev build and the installed app can still run side by side.
func singleInstanceID(executable string) string {
	hash := sha256.Sum256([]byte(executable))
	return singleInstanceIDPrefix + hex.EncodeToString(hash[:8])
}

// secondLaunchShowsMainWindow keeps a login item start quiet; any other second launch means the user wants the window.
func secondLaunchShowsMainWindow(secondLaunchArguments []string) bool {
	return !wasLaunchedAtLogin(secondLaunchArguments[min(1, len(secondLaunchArguments)):], false)
}

// deepLinkScheme is the URL scheme from build/darwin/Info.plist.
const deepLinkScheme = "acloud-playrooms://"

// secondLaunchDeepLink returns the deep link a second copy was started with, if any.
func secondLaunchDeepLink(secondLaunchArguments []string) (string, bool) {
	for _, argument := range secondLaunchArguments[min(1, len(secondLaunchArguments)):] {
		if strings.HasPrefix(argument, deepLinkScheme) {
			return argument, true
		}
	}
	return "", false
}

// secondLaunchWindow retains requests received before the main window is ready.
type secondLaunchWindow struct {
	lock           sync.Mutex
	showMainWindow func()
	openDeepLink   func(string)
	pending        bool
	pendingLinks   []string
}

// setHandlers installs the window actions and delivers what arrived earlier. openDeepLink also shows the window.
func (window *secondLaunchWindow) setHandlers(show func(), openDeepLink func(string)) {
	window.lock.Lock()
	window.showMainWindow = show
	window.openDeepLink = openDeepLink
	pending := window.pending
	links := window.pendingLinks
	window.pending = false
	window.pendingLinks = nil
	window.lock.Unlock()
	if pending {
		show()
	}
	for _, link := range links {
		openDeepLink(link)
	}
}

// handleSecondLaunch runs in the app that keeps running; Wails has already ended the second copy.
func (window *secondLaunchWindow) handleSecondLaunch(secondLaunch application.SecondInstanceData) {
	if !secondLaunchShowsMainWindow(secondLaunch.Args) {
		return
	}
	link, hasLink := secondLaunchDeepLink(secondLaunch.Args)
	window.lock.Lock()
	show, open := window.showMainWindow, window.openDeepLink
	if show == nil {
		if hasLink {
			window.pendingLinks = append(window.pendingLinks, link)
		} else {
			window.pending = true
		}
	}
	window.lock.Unlock()
	if show == nil {
		return
	}
	if hasLink {
		open(link)
		return
	}
	show()
}
