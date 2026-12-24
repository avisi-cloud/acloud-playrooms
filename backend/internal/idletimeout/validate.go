package idletimeout

import (
	"fmt"
	"strings"
	"time"
)

const MinIdleTimeout = 15 * time.Minute
const IdleTimeoutOff = "off"

// Validate refuses what `--idle-timeout` refuses; blank leaves the flag off.
func Validate(value string) error {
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
