package playroom

import (
	"context"
	"strings"
	"testing"
)

func TestValidateHoldMatchesAcloud(t *testing.T) {
	for _, accepted := range []string{"off", "1m", "2h", "4h", "8h", "24h", "1h30m", "23h59m59s"} {
		if err := ValidateHold(accepted); err != nil {
			t.Errorf("ValidateHold(%q) = %v, want nil", accepted, err)
		}
	}
	for value, want := range map[string]string{
		"": "invalid hold", " 4h ": "invalid hold", "soon": "invalid hold", "4": "invalid hold", "OFF": "invalid hold",
		"0": "more than 0", "0s": "more than 0", "-1h": "more than 0",
		"24h1s": "at most 24h", "25h": "at most 24h", "48h": "at most 24h",
	} {
		err := ValidateHold(value)
		if err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("ValidateHold(%q) = %v, want an error with %q", value, err, want)
		}
	}
}

func TestHoldRefusesABadValueBeforeRunningAnything(t *testing.T) {
	err := Hold(context.Background(), "op", HoldInput{Name: "demo", Playhouse: "ph", For: "48h"})
	if err == nil || !strings.Contains(err.Error(), "at most 24h") {
		t.Fatalf("Hold(48h) = %v, want the 24h refusal", err)
	}
}
