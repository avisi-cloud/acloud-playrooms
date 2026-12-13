//go:build gui

package gui

import (
	"sync"
	"time"
)

type windowCloseAction string

const (
	windowCloseAsk         windowCloseAction = "ask"
	windowCloseKeepRunning windowCloseAction = "keep-running"
	windowCloseQuit        windowCloseAction = "quit"
	windowCloseSaveTimeout                   = 5 * time.Second
)

type windowCloseState struct {
	lock         sync.Mutex
	ready        bool
	choice       windowCloseAction
	questionOpen bool
	answer       windowCloseAction
	acknowledged chan struct{}
}

func windowCloseActionOf(keepRunning, choiceMade bool) windowCloseAction {
	if keepRunning {
		return windowCloseKeepRunning
	}
	if choiceMade {
		return windowCloseQuit
	}
	return windowCloseAsk
}

func (state *windowCloseState) setChoice(keepRunning, choiceMade bool) {
	state.lock.Lock()
	defer state.lock.Unlock()
	state.ready = true
	state.choice = windowCloseActionOf(keepRunning, choiceMade)
	if state.acknowledged != nil && choiceMade && state.choice == state.answer {
		close(state.acknowledged)
		state.acknowledged = nil
	}
}

func (state *windowCloseState) action() windowCloseAction {
	state.lock.Lock()
	defer state.lock.Unlock()
	if state.questionOpen {
		return windowCloseAsk
	}
	// Before the frontend loads preferences, closing must still work if it never starts.
	if !state.ready {
		return windowCloseQuit
	}
	return state.choice
}

func (state *windowCloseState) startQuestion() bool {
	state.lock.Lock()
	defer state.lock.Unlock()
	if state.questionOpen {
		return false
	}
	state.questionOpen = true
	return true
}

type windowCloseHandlers struct {
	question   func(func(windowCloseAction))
	saveChoice func(bool)
	hide       func()
	quit       func()
	warn       func()
}

// ask runs off the main thread; native dialog callbacks only send to a buffered channel.
func (state *windowCloseState) ask(handlers windowCloseHandlers, saveTimeout time.Duration) {
	defer func() {
		state.lock.Lock()
		state.questionOpen = false
		state.acknowledged = nil
		state.lock.Unlock()
	}()
	answers := make(chan windowCloseAction, 1)
	handlers.question(func(answer windowCloseAction) {
		select {
		case answers <- answer:
		default:
		}
	})
	answer := <-answers
	if answer != windowCloseKeepRunning && answer != windowCloseQuit {
		return
	}
	acknowledged := make(chan struct{})
	state.lock.Lock()
	state.answer = answer
	state.acknowledged = acknowledged
	state.lock.Unlock()
	handlers.saveChoice(answer == windowCloseKeepRunning)
	timer := time.NewTimer(saveTimeout)
	defer timer.Stop()
	select {
	case <-acknowledged:
		if answer == windowCloseKeepRunning {
			handlers.hide()
		} else {
			handlers.quit()
		}
	case <-timer.C:
		handlers.warn()
		handlers.quit()
	}
}
