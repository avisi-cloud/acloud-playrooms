package playroom

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

func TestValidateIdleTimeoutMatchesAcloud(t *testing.T) {
	for _, accepted := range []string{"", "  ", "off", "15m", "1h", "90m", "1h30m", "24h", "20m30s", " 2h "} {
		if err := ValidateIdleTimeout(accepted); err != nil {
			t.Errorf("ValidateIdleTimeout(%q) = %v, want nil", accepted, err)
		}
	}
	for value, want := range map[string]string{
		"soon": "invalid idle timeout", "1": "invalid idle timeout", "OFF": "invalid idle timeout",
		"14m": "the minimum is 15m", "14m59s": "the minimum is 15m", "0": "the minimum is 15m", "-1h": "the minimum is 15m",
	} {
		err := ValidateIdleTimeout(value)
		if err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("ValidateIdleTimeout(%q) = %v, want an error with %q", value, err, want)
		}
	}
}

func TestCreateRefusesAnIdleTimeoutForAnEphemeralRoom(t *testing.T) {
	err := validateCreateInput(CreateInput{Ephemeral: true, IdleTimeout: "1h"})
	if err == nil || !strings.Contains(err.Error(), "ephemeral") {
		t.Fatalf("validateCreateInput(ephemeral + idle timeout) = %v, want an ephemeral error", err)
	}
	if err := validateCreateInput(CreateInput{Ephemeral: true, IdleTimeout: "off"}); err == nil {
		t.Error("even off is refused with ephemeral, as acloud does")
	}
	if err := validateCreateInput(CreateInput{Ephemeral: true}); err != nil {
		t.Errorf("an ephemeral room without a timeout = %v, want nil", err)
	}
	if err := validateCreateInput(CreateInput{IdleTimeout: "1h"}); err != nil {
		t.Errorf("a persistent room with a timeout = %v, want nil", err)
	}
}

func TestCreateAndUpdateRefuseAShortIdleTimeoutBeforeRunning(t *testing.T) {
	if err := validateCreateInput(CreateInput{IdleTimeout: "5m"}); err == nil || !strings.Contains(err.Error(), "minimum is 15m") {
		t.Errorf("validateCreateInput(5m) = %v", err)
	}
	if err := validateUpdateInput(UpdateInput{IdleTimeout: "soon"}); err == nil || !strings.Contains(err.Error(), "invalid idle timeout") {
		t.Errorf("validateUpdateInput(soon) = %v", err)
	}
	if err := validateUpdateInput(UpdateInput{IdleTimeout: "off"}); err != nil {
		t.Errorf("validateUpdateInput(off) = %v, want nil", err)
	}
}

// Trimmed from `acloud playroom list -o json` (0.42.0-beta.3).
const idleListJSON = `[
  {"name":"on","status":"Ready","idle":{"state":"on","timeout":"1h","lastActivity":"2026-12-24T10:00:00Z","lastReason":"claude","holdUntil":null,"stopsAt":"2026-12-24T11:00:00Z","stoppedAt":null}},
  {"name":"hold","status":"Ready","idle":{"state":"on","timeout":"1h","lastActivity":"2026-12-24T10:00:00Z","lastReason":"ssh","holdUntil":"2026-12-24T12:00:00Z","stopsAt":"2026-12-24T12:00:00Z","stoppedAt":null}},
  {"name":"off","status":"Ready","idle":{"state":"off","timeout":"","lastActivity":null,"lastReason":"","holdUntil":null,"stopsAt":null,"stoppedAt":null}},
  {"name":"quiet","status":"Ready","idle":{"state":"no-reporter","timeout":"1h","lastActivity":null,"lastReason":"","holdUntil":null,"stopsAt":null,"stoppedAt":null}},
  {"name":"new","status":"Ready","idle":{"state":"unknown","timeout":"1h"}},
  {"name":"stopped","status":"Stopped","idle":{"state":"on","timeout":"1h","stoppedAt":"2026-12-24T09:30:00Z"}},
  {"name":"older-acloud","status":"Ready"}
]`

func TestListingDecodesEveryIdleState(t *testing.T) {
	var rows []Listing
	if err := json.Unmarshal([]byte(idleListJSON), &rows); err != nil {
		t.Fatalf("decode playroom list: %v", err)
	}
	if len(rows) != 7 {
		t.Fatalf("got %d rows, want 7", len(rows))
	}
	at := func(text string) *time.Time {
		parsed, err := time.Parse(time.RFC3339, text)
		if err != nil {
			t.Fatal(err)
		}
		return &parsed
	}
	equalTimes := func(name string, got, want *time.Time) {
		t.Helper()
		if (got == nil) != (want == nil) || (got != nil && !got.Equal(*want)) {
			t.Errorf("%s = %v, want %v", name, got, want)
		}
	}

	on := rows[0].Idle
	if on == nil || on.State != IdleStopOn || on.Timeout != "1h" || on.LastReason != "claude" {
		t.Fatalf("on = %+v", on)
	}
	equalTimes("on lastActivity", on.LastActivity, at("2026-12-24T10:00:00Z"))
	equalTimes("on stopsAt", on.StopsAt, at("2026-12-24T11:00:00Z"))
	equalTimes("on holdUntil", on.HoldUntil, nil)

	hold := rows[1].Idle
	equalTimes("hold holdUntil", hold.HoldUntil, at("2026-12-24T12:00:00Z"))
	equalTimes("hold stopsAt", hold.StopsAt, at("2026-12-24T12:00:00Z"))

	if off := rows[2].Idle; off == nil || off.State != IdleStopOff || off.Timeout != "" || off.StopsAt != nil {
		t.Errorf("off = %+v", off)
	}
	if quiet := rows[3].Idle; quiet == nil || quiet.State != IdleStopNoReporter || quiet.StopsAt != nil || quiet.LastActivity != nil {
		t.Errorf("no-reporter = %+v", quiet)
	}
	if unknown := rows[4].Idle; unknown == nil || unknown.State != IdleStopUnknown || unknown.StopsAt != nil {
		t.Errorf("unknown = %+v", unknown)
	}
	stopped := rows[5].Idle
	if stopped == nil || stopped.State != IdleStopOn {
		t.Fatalf("stopped = %+v", stopped)
	}
	equalTimes("stopped stoppedAt", stopped.StoppedAt, at("2026-12-24T09:30:00Z"))
	equalTimes("stopped stopsAt", stopped.StopsAt, nil)

	// An acloud before 0.42.0-beta.3 says nothing, which must not read as "off".
	if rows[6].Idle != nil {
		t.Errorf("a room without idle = %+v, want nil", rows[6].Idle)
	}
}

func TestIdleStopReadsAnUnknownStateAsUnknown(t *testing.T) {
	var rows []Listing
	if err := json.Unmarshal([]byte(`[{"name":"a","idle":{"state":"paused","timeout":"1h"}},{"name":"b","idle":{"timeout":"1h"}}]`), &rows); err != nil {
		t.Fatal(err)
	}
	if rows[0].Idle.State != IdleStopUnknown {
		t.Errorf("a state from a newer acloud = %q, want unknown", rows[0].Idle.State)
	}
	if rows[1].Idle.State != "" {
		t.Errorf("a missing state = %q, want blank, never a guess", rows[1].Idle.State)
	}
}

func TestIdleStopKeepsABadTimeNilWithoutHidingTheRoom(t *testing.T) {
	var rows []Listing
	data := `[{"name":"a","createdAt":"2026-10-23T09:00:00Z","idle":{"state":"on","timeout":"1h","stopsAt":"tomorrow","lastActivity":"2026-12-24T10:00:00Z","stoppedAt":"0001-01-01T00:00:00Z"}}]`
	if err := json.Unmarshal([]byte(data), &rows); err != nil {
		t.Fatalf("a bad time failed the whole list: %v", err)
	}
	idle := rows[0].Idle
	if idle.State != IdleStopOn || idle.StopsAt != nil || idle.StoppedAt != nil || idle.LastActivity == nil {
		t.Errorf("idle = %+v, want state on, a readable lastActivity and no other times", idle)
	}
	if rows[0].CreatedAt == nil {
		t.Error("the room lost its own date")
	}
}
