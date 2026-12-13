//go:build gui

package gui

import (
	"context"
	"sync/atomic"
	"testing"
	"time"

	"github.com/avisi-cloud/acloud-playrooms/backend/local"
)

type fakeTicker struct {
	ticks   chan time.Time
	stopped atomic.Bool
}

func newFakePoller(reads chan tailscaleReading, changed func(tailscaleReading)) (*tailscalePoller, *fakeTicker, *atomic.Int32) {
	ticker := &fakeTicker{ticks: make(chan time.Time)}
	var count atomic.Int32
	poller := newTailscalePoller(changed)
	poller.read = func(context.Context) tailscaleReading {
		count.Add(1)
		return <-reads
	}
	poller.newTicker = func() (<-chan time.Time, func()) {
		return ticker.ticks, func() { ticker.stopped.Store(true) }
	}
	return poller, ticker, &count
}

func waitFor(t *testing.T, ch <-chan tailscaleReading) tailscaleReading {
	t.Helper()
	select {
	case reading := <-ch:
		return reading
	case <-time.After(5 * time.Second):
		t.Fatal("no reading reported")
		return tailscaleReading{}
	}
}

func TestTailscalePollerReadsNowAndOnEveryTick(t *testing.T) {
	reads := make(chan tailscaleReading)
	reported := make(chan tailscaleReading, 4)
	poller, ticker, count := newFakePoller(reads, func(reading tailscaleReading) { reported <- reading })
	connected := tailscaleReading{State: local.TailscaleConnected, Reported: true}
	off := tailscaleReading{State: local.TailscaleTurnedOff, Reported: true}

	poller.Start()
	poller.Start() // a second Start must not start a second reader
	reads <- connected
	if got := waitFor(t, reported); got != connected {
		t.Fatalf("first reading = %+v", got)
	}
	ticker.ticks <- time.Time{}
	reads <- off
	if got := waitFor(t, reported); got != off {
		t.Fatalf("second reading = %+v", got)
	}
	if count.Load() != 2 {
		t.Fatalf("reads = %d, want 2", count.Load())
	}
	poller.Stop()
}

func TestTailscalePollerStopsReadingAndReportingAfterStop(t *testing.T) {
	reads := make(chan tailscaleReading, 1)
	reported := make(chan tailscaleReading, 4)
	poller, ticker, count := newFakePoller(reads, func(reading tailscaleReading) { reported <- reading })

	poller.Start()
	reads <- tailscaleReading{State: local.TailscaleConnected, Reported: true}
	waitFor(t, reported)
	poller.Stop()
	poller.Stop() // stopping twice is fine

	if !ticker.stopped.Load() {
		t.Fatal("the ticker was not stopped")
	}
	select {
	case ticker.ticks <- time.Time{}:
		t.Fatal("the stopped poller still listens to ticks")
	default:
	}
	if count.Load() != 1 || len(reported) != 0 {
		t.Fatalf("reads = %d, extra reports = %d", count.Load(), len(reported))
	}
}

func TestTailscalePollerDropsAReadingThatFinishesAfterStop(t *testing.T) {
	started := make(chan struct{})
	reported := make(chan tailscaleReading, 1)
	poller := newTailscalePoller(func(reading tailscaleReading) { reported <- reading })
	poller.newTicker = func() (<-chan time.Time, func()) { return make(chan time.Time), func() {} }
	poller.read = func(ctx context.Context) tailscaleReading {
		close(started)
		<-ctx.Done()
		return tailscaleReading{State: local.TailscaleConnected, Reported: true}
	}
	poller.Start()
	<-started
	poller.Stop()
	if len(reported) != 0 {
		t.Fatal("a reading that finished after Stop was reported")
	}
}

func TestTailscalePollerCanStartAgainAfterStop(t *testing.T) {
	reads := make(chan tailscaleReading, 2)
	reported := make(chan tailscaleReading, 4)
	poller, _, count := newFakePoller(reads, func(reading tailscaleReading) { reported <- reading })
	for range 2 {
		reads <- tailscaleReading{State: local.TailscaleLoggedOut, Reported: true}
		poller.Start()
		waitFor(t, reported)
		poller.Stop()
	}
	if count.Load() != 2 {
		t.Fatalf("reads = %d, want 2", count.Load())
	}
}
