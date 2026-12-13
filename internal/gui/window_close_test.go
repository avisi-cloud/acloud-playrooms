//go:build gui

package gui

import (
	"testing"
	"time"
)

func TestWindowCloseAction(t *testing.T) {
	for _, test := range []struct {
		name                    string
		keepRunning, choiceMade bool
		want                    windowCloseAction
	}{
		{"new or legacy false", false, false, windowCloseAsk},
		{"legacy true", true, false, windowCloseKeepRunning},
		{"answered keep running", true, true, windowCloseKeepRunning},
		{"answered quit", false, true, windowCloseQuit},
	} {
		t.Run(test.name, func(t *testing.T) {
			state := &windowCloseState{}
			state.setChoice(test.keepRunning, test.choiceMade)
			if got := state.action(); got != test.want {
				t.Fatalf("got %q, want %q", got, test.want)
			}
		})
	}
	if got := (&windowCloseState{}).action(); got != windowCloseQuit {
		t.Fatalf("before frontend startup, got %q, want quit", got)
	}
}

func TestWindowCloseQuestion(t *testing.T) {
	for _, answer := range []windowCloseAction{windowCloseKeepRunning, windowCloseQuit, windowCloseAsk, "unknown"} {
		t.Run(string(answer), func(t *testing.T) {
			state := &windowCloseState{}
			state.setChoice(false, false)
			if !state.startQuestion() || state.startQuestion() {
				t.Fatal("only one close question should open")
			}
			hidden, quit, saved := false, false, false
			state.ask(windowCloseHandlers{
				question: func(respond func(windowCloseAction)) {
					respond(answer)
					if state.action() != windowCloseAsk {
						t.Fatal("a pending question must cancel further closes")
					}
				},
				saveChoice: func(keepRunning bool) {
					if hidden || quit {
						t.Fatal("closed before saving")
					}
					saved = true
					state.setChoice(keepRunning, true)
				},
				hide: func() { hidden = true },
				quit: func() { quit = true },
				warn: func() { t.Fatal("unexpected timeout") },
			}, time.Second)
			if hidden != (answer == windowCloseKeepRunning) || quit != (answer == windowCloseQuit) {
				t.Fatalf("answer %q: hidden=%v quit=%v", answer, hidden, quit)
			}
			if answer == windowCloseAsk || answer == "unknown" {
				if saved || state.action() != windowCloseAsk || !state.startQuestion() {
					t.Fatal("dismissal must leave the choice unanswered and allow another question")
				}
			} else if !saved || state.action() != answer {
				t.Fatal("answer must be remembered")
			}
		})
	}
}

func TestWindowCloseWithoutAcknowledgementQuits(t *testing.T) {
	for _, acknowledge := range []func(*windowCloseState){
		func(*windowCloseState) {},
		func(state *windowCloseState) { state.setChoice(false, false) },
		func(state *windowCloseState) { state.setChoice(false, true) },
	} {
		state := &windowCloseState{}
		state.setChoice(false, false)
		state.startQuestion()
		warned, quit := false, false
		state.ask(windowCloseHandlers{
			question:   func(answer func(windowCloseAction)) { answer(windowCloseKeepRunning) },
			saveChoice: func(bool) { acknowledge(state) },
			hide:       func() { t.Fatal("must not hide without a matching saved choice") },
			quit:       func() { quit = true },
			warn:       func() { warned = true },
		}, 0)
		if !warned || !quit {
			t.Fatal("missing acknowledgement must log and quit")
		}
	}
}
