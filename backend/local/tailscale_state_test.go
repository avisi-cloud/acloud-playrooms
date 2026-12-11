package local

import (
	"context"
	"errors"
	"testing"

	"github.com/avisi-cloud/acloud-playrooms/backend/tools"
)

func TestReadTailscaleStateMapsEveryBackendState(t *testing.T) {
	cases := []struct {
		name    string
		script  string
		want    TailscaleState
		raw     string
		wantErr error
	}{
		{"running", `echo '{"BackendState":"Running"}'`, TailscaleConnected, "Running", nil},
		{"needs login", `echo '{"BackendState":"NeedsLogin"}'; exit 1`, TailscaleLoggedOut, "NeedsLogin", nil},
		{"needs approval", `echo '{"BackendState":"NeedsMachineAuth"}'; exit 1`, TailscaleWaitingForApproval, "NeedsMachineAuth", nil},
		{"stopped", `echo '{"BackendState":"Stopped"}'; exit 1`, TailscaleTurnedOff, "Stopped", nil},
		{"other", `echo '{"BackendState":"Starting"}'`, TailscaleUnknown, "Starting", nil},
		{"not json", `echo 'nope'`, TailscaleUnknown, "", errTailscaleNotReported},
		{"no state", `echo '{}'`, TailscaleUnknown, "", errTailscaleNotReported},
	}
	for _, testCase := range cases {
		t.Run(testCase.name, func(t *testing.T) {
			path := writeFakeCommand(t, "tailscale", `[ "$1 $2" = "status --json" ] || exit 9`+"\n"+testCase.script)
			state, raw, err := ReadTailscaleState(context.Background(), tools.TailscaleBinaryStatus{Found: true, Path: path})
			if state != testCase.want || raw != testCase.raw || !errors.Is(err, testCase.wantErr) {
				t.Fatalf("got %q, %q, %v", state, raw, err)
			}
		})
	}
}
