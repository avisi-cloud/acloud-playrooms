//go:build gui

package gui

import (
	"regexp"
	"testing"

	"github.com/wailsapp/wails/v3/pkg/application"
)

func TestSingleInstanceIDIsPerExecutable(t *testing.T) {
	installed := singleInstanceID("/Applications/Acloud Playrooms.app/Contents/MacOS/acloud-playrooms")
	development := singleInstanceID("/Users/someone/acloud-playrooms/bin/acloud-playrooms")
	if installed != singleInstanceID("/Applications/Acloud Playrooms.app/Contents/MacOS/acloud-playrooms") {
		t.Fatal("the same executable got another ID")
	}
	if installed == development {
		t.Fatal("a dev build and the installed app share an ID")
	}
	// Wails uses the ID as a lock file name and a notification name.
	if !regexp.MustCompile(`^nl\.avisi\.acloud-playrooms\.[0-9a-f]{16}$`).MatchString(installed) {
		t.Fatalf("ID: %q", installed)
	}
}

func TestSecondLaunchShowsMainWindow(t *testing.T) {
	executable := "/Applications/Acloud Playrooms.app/Contents/MacOS/acloud-playrooms"
	cases := []struct {
		name      string
		arguments []string
		want      bool
	}{
		{"LaunchAgent login start", []string{executable, launchedAtLoginArgument}, false},
		{"plain launch", []string{executable}, true},
		{"launch with other arguments", []string{executable, "-NSDocumentRevisionsDebugMode", "YES"}, true},
		{"no arguments reported", nil, true},
	}
	for _, test := range cases {
		t.Run(test.name, func(t *testing.T) {
			if got := secondLaunchShowsMainWindow(test.arguments); got != test.want {
				t.Fatalf("got %v, want %v", got, test.want)
			}
		})
	}
}

func TestHandleSecondLaunchShowsTheRunningWindow(t *testing.T) {
	shows := 0
	app := &App{showMainWindow: func() { shows++ }}
	app.handleSecondLaunch(application.SecondInstanceData{Args: []string{"acloud-playrooms", launchedAtLoginArgument}})
	if shows != 0 {
		t.Fatal("a login item start showed the window")
	}
	app.handleSecondLaunch(application.SecondInstanceData{Args: []string{"acloud-playrooms"}})
	if shows != 1 {
		t.Fatalf("shows: %d", shows)
	}
}

func TestHandleSecondLaunchBeforeTheWindowExists(t *testing.T) {
	app := &App{}
	app.handleSecondLaunch(application.SecondInstanceData{Args: []string{"acloud-playrooms"}})
}
