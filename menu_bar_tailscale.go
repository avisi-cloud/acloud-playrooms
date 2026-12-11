//go:build gui

package gui

import (
	"context"
	"sync"
	"time"

	"github.com/avisi-cloud/acloud-playrooms/backend/local"
	"github.com/avisi-cloud/acloud-playrooms/backend/tools"
)

// tailscalePollInterval is how often the menu bar reads Tailscale while the playhouse uses it.
const tailscalePollInterval = 30 * time.Second

// tailscaleReading is the state shown in the menu; Reported is false when it could not be read.
type tailscaleReading struct {
	State    local.TailscaleState
	Reported bool
}

func readTailscaleForMenuBar(ctx context.Context) tailscaleReading {
	binary := tools.DescribeTailscaleBinary()
	if !binary.Found {
		return tailscaleReading{}
	}
	state, _, err := local.ReadTailscaleState(ctx, binary)
	return tailscaleReading{State: state, Reported: err == nil && state != local.TailscaleUnknown}
}

// tailscalePoller reads Tailscale on a timer, only between Start and Stop.
type tailscalePoller struct {
	read      func(context.Context) tailscaleReading
	newTicker func() (ticks <-chan time.Time, stop func())
	changed   func(tailscaleReading)

	mutex  sync.Mutex
	cancel context.CancelFunc
	done   chan struct{}
}

func newTailscalePoller(changed func(tailscaleReading)) *tailscalePoller {
	return &tailscalePoller{
		read: readTailscaleForMenuBar,
		newTicker: func() (<-chan time.Time, func()) {
			ticker := time.NewTicker(tailscalePollInterval)
			return ticker.C, ticker.Stop
		},
		changed: changed,
	}
}

// Start reads once now, then on every tick. It does nothing when already running.
func (poller *tailscalePoller) Start() {
	poller.mutex.Lock()
	defer poller.mutex.Unlock()
	if poller.cancel != nil {
		return
	}
	ctx, cancel := context.WithCancel(context.Background())
	poller.cancel = cancel
	done := make(chan struct{})
	poller.done = done
	ticks, stopTicker := poller.newTicker()
	go func() {
		defer close(done)
		defer stopTicker()
		for {
			reading := poller.read(ctx)
			if ctx.Err() != nil {
				return
			}
			poller.changed(reading)
			select {
			case <-ctx.Done():
				return
			case <-ticks:
			}
		}
	}()
}

// Stop ends the timer and waits for a running read to finish, so nothing reports afterwards.
func (poller *tailscalePoller) Stop() {
	poller.mutex.Lock()
	cancel, done := poller.cancel, poller.done
	poller.cancel, poller.done = nil, nil
	poller.mutex.Unlock()
	if cancel == nil {
		return
	}
	cancel()
	<-done
}
