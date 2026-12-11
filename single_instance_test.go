//go:build gui

package gui

import (
	"regexp"
	"sync"
	"sync/atomic"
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
	window := &secondLaunchWindow{}
	window.setShowMainWindow(func() { shows++ })
	window.handleSecondLaunch(application.SecondInstanceData{Args: []string{"acloud-playrooms", launchedAtLoginArgument}})
	if shows != 0 {
		t.Fatal("a login item start showed the window")
	}
	window.handleSecondLaunch(application.SecondInstanceData{Args: []string{"acloud-playrooms"}})
	if shows != 1 {
		t.Fatalf("shows: %d", shows)
	}
}

func TestHandleSecondLaunchBeforeTheWindowExists(t *testing.T) {
	window := &secondLaunchWindow{}
	shows := 0
	window.handleSecondLaunch(application.SecondInstanceData{Args: []string{"acloud-playrooms"}})
	window.handleSecondLaunch(application.SecondInstanceData{Args: []string{"acloud-playrooms"}})
	window.setShowMainWindow(func() { shows++ })
	if shows != 1 {
		t.Fatalf("queued requests: shows = %d", shows)
	}
	window.setShowMainWindow(func() { shows++ })
	if shows != 1 {
		t.Fatal("an already delivered request was delivered again")
	}
}

func TestLoginSecondLaunchBeforeTheWindowExistsStaysHidden(t *testing.T) {
	window := &secondLaunchWindow{}
	window.handleSecondLaunch(application.SecondInstanceData{Args: []string{"acloud-playrooms", launchedAtLoginArgument}})
	window.setShowMainWindow(func() { t.Fatal("login launch queued a window request") })
}

func TestSecondLaunchWhileTheWindowBecomesReady(t *testing.T) {
	window := &secondLaunchWindow{}
	var shows atomic.Int32
	var workers sync.WaitGroup
	workers.Go(func() { window.setShowMainWindow(func() { shows.Add(1) }) })
	workers.Go(func() { window.handleSecondLaunch(application.SecondInstanceData{}) })
	workers.Wait()
	if shows.Load() != 1 {
		t.Fatalf("shows: %d", shows.Load())
	}
}
