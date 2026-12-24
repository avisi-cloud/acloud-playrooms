package playroom

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
)

// MinIdleTimeout is acloud's shortest idle timeout, so a room has time to be used after it starts.
const MinIdleTimeout = 15 * time.Minute

// IdleTimeoutOff is the --idle-timeout value that turns idle stop off for a room.
const IdleTimeoutOff = "off"

// IdleStopState says what idle stop does for one room, as `playroom list` reports it.
type IdleStopState string

const (
	// IdleStopOn: the room stops at StopsAt.
	IdleStopOn IdleStopState = "on"
	// IdleStopOff: idle stop is turned off for the room.
	IdleStopOff IdleStopState = "off"
	// IdleStopNoReporter: the room never reported activity, so it does not stop.
	IdleStopNoReporter IdleStopState = "no-reporter"
	// IdleStopUnknown: the playhouse has no working idle reaper yet, or the room just started.
	IdleStopUnknown IdleStopState = "unknown"
)

// UnmarshalJSON reads a state this app does not know as unknown, never as one of the four it does.
func (state *IdleStopState) UnmarshalJSON(data []byte) error {
	var text string
	if err := json.Unmarshal(data, &text); err != nil {
		return err
	}
	switch known := IdleStopState(text); known {
	case IdleStopOn, IdleStopOff, IdleStopNoReporter, IdleStopUnknown:
		*state = known
	default:
		*state = IdleStopUnknown
	}
	return nil
}

// IdleStop is the idle stop part of a room in `acloud playroom list -o json` (acloud 0.42.0-beta.3).
// A time that is missing or unreadable stays nil.
type IdleStop struct {
	State IdleStopState `json:"State"`
	// Timeout is a duration such as "1h"; empty when idle stop is off or the room never got one.
	Timeout string `json:"Timeout"`
	// LastActivity is when the room was last in use, and LastReason what that was:
	// "ssh", the name of a coding agent, or "started".
	LastActivity *time.Time `json:"LastActivity"`
	LastReason   string     `json:"LastReason"`
	// HoldUntil is set while the room is kept running on purpose.
	HoldUntil *time.Time `json:"HoldUntil"`
	// StopsAt already takes the hold into account; nil for a stopped room.
	StopsAt *time.Time `json:"StopsAt"`
	// StoppedAt is set while the room is stopped for having been idle.
	StoppedAt *time.Time `json:"StoppedAt"`
}

// UnmarshalJSON reads a time that does not parse as a missing time, so one bad
// field never hides the room, like Listing does for its date.
func (idle *IdleStop) UnmarshalJSON(data []byte) error {
	type plain IdleStop
	row := struct {
		*plain
		LastActivity json.RawMessage `json:"LastActivity"`
		HoldUntil    json.RawMessage `json:"HoldUntil"`
		StopsAt      json.RawMessage `json:"StopsAt"`
		StoppedAt    json.RawMessage `json:"StoppedAt"`
	}{plain: (*plain)(idle)}
	if err := json.Unmarshal(data, &row); err != nil {
		return err
	}
	idle.LastActivity = readIdleTime(row.LastActivity)
	idle.HoldUntil = readIdleTime(row.HoldUntil)
	idle.StopsAt = readIdleTime(row.StopsAt)
	idle.StoppedAt = readIdleTime(row.StoppedAt)
	return nil
}

func readIdleTime(raw json.RawMessage) *time.Time {
	var at time.Time
	if json.Unmarshal(raw, &at) != nil || at.IsZero() {
		return nil
	}
	return &at
}

// ValidateIdleTimeout refuses what `--idle-timeout` refuses; blank leaves the flag off.
func ValidateIdleTimeout(value string) error {
	value = strings.TrimSpace(value)
	if value == "" || value == IdleTimeoutOff {
		return nil
	}
	duration, err := time.ParseDuration(value)
	if err != nil {
		return fmt.Errorf("invalid idle timeout %q; use a duration such as 1h or 90m, or off", value)
	}
	if duration < MinIdleTimeout {
		return fmt.Errorf("idle timeout %s is too short; the minimum is 15m", value)
	}
	return nil
}

// validateCreateIdleTimeout adds acloud's refusal of idle stop on an ephemeral room.
func validateCreateIdleTimeout(input CreateInput) error {
	if input.Ephemeral && strings.TrimSpace(input.IdleTimeout) != "" {
		return errors.New("an idle timeout cannot be used with an ephemeral playroom: it never stops by itself, because that would wipe its home directory")
	}
	return ValidateIdleTimeout(input.IdleTimeout)
}
