package local

import (
	"context"
	"encoding/json"
	"errors"
	"os/exec"

	"github.com/avisi-cloud/acloud-playrooms/backend/tools"
)

// TailscaleState is what `tailscale status --json` says about this device.
type TailscaleState string

const (
	TailscaleConnected          TailscaleState = "connected"
	TailscaleLoggedOut          TailscaleState = "logged-out"
	TailscaleWaitingForApproval TailscaleState = "waiting-for-approval"
	TailscaleTurnedOff          TailscaleState = "turned-off"
	// TailscaleUnknown is any state this app has no word for.
	TailscaleUnknown TailscaleState = "unknown"
)

var (
	errTailscaleTimeout     = errors.New("tailscale did not report its state in time")
	errTailscaleNotReported = errors.New("tailscale did not report its state")
)

// parseTailscaleState maps a BackendState to a state.
func parseTailscaleState(backendState string) TailscaleState {
	switch backendState {
	case "Running":
		return TailscaleConnected
	case "NeedsLogin":
		return TailscaleLoggedOut
	case "NeedsMachineAuth":
		return TailscaleWaitingForApproval
	case "Stopped":
		return TailscaleTurnedOff
	}
	return TailscaleUnknown
}

// ReadTailscaleState runs `tailscale status --json`, which only reports. It also returns the raw
// BackendState, so a caller can quote a state it has no word for. The binary must be found.
func ReadTailscaleState(ctx context.Context, binary tools.TailscaleBinaryStatus) (TailscaleState, string, error) {
	statusContext, cancel := context.WithTimeout(ctx, tailscaleStatusTimeout)
	defer cancel()
	command := exec.CommandContext(statusContext, binary.Path, "status", "--json")
	command.WaitDelay = healthCommandWaitDelay
	// A stopped or logged-out Tailscale exits non-zero but still prints its state.
	output, _ := command.Output()
	if errors.Is(statusContext.Err(), context.DeadlineExceeded) {
		return TailscaleUnknown, "", errTailscaleTimeout
	}
	var status struct{ BackendState string }
	if err := json.Unmarshal(output, &status); err != nil || status.BackendState == "" {
		return TailscaleUnknown, "", errTailscaleNotReported
	}
	return parseTailscaleState(status.BackendState), status.BackendState, nil
}
