//go:build gui

package gui

import (
	"crypto/sha256"
	"encoding/hex"
	"log"
	"os"
	"path/filepath"

	"github.com/wailsapp/wails/v3/pkg/application"
)

const singleInstanceIDPrefix = "nl.avisi.acloud-playrooms."

// singleInstanceOptions stops a second copy of the same executable, such as the one the LaunchAgent starts when Open at login is turned on.
func singleInstanceOptions(app *App) *application.SingleInstanceOptions {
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
		OnSecondInstanceLaunch: app.handleSecondLaunch,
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

// handleSecondLaunch runs in the app that keeps running; Wails has already ended the second copy.
func (app *App) handleSecondLaunch(secondLaunch application.SecondInstanceData) {
	if !secondLaunchShowsMainWindow(secondLaunch.Args) {
		return
	}
	if err := app.ShowMainWindow(); err != nil {
		log.Printf("Could not show the window for a second launch: %v", err)
	}
}
