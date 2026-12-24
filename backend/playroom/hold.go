package playroom

import (
	"context"
	"fmt"
	"time"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
)

// HoldOff is the --for value that clears a hold.
const HoldOff = "off"

// MaxHold is the longest hold acloud accepts.
const MaxHold = 24 * time.Hour

// HoldInput is what the GUI sends for `acloud playroom hold` (alpha in acloud).
type HoldInput struct {
	Name      string
	Playhouse string
	// For is how long to keep the room running, such as "4h", or HoldOff to clear the hold.
	For          string
	Force        bool
	ForceInstall bool
}

// Hold runs `acloud playroom hold`, keeping an idle room from stopping for a while.
func Hold(ctx context.Context, operationID string, input HoldInput) error {
	if err := ValidateHold(input.For); err != nil {
		return err
	}
	_, err := cli.Run(ctx, buildHoldArguments(input), cli.Options{OperationID: operationID})
	return err
}

// ValidateHold refuses what `hold --for` refuses, so a bad value never reaches acloud.
func ValidateHold(value string) error {
	if value == HoldOff {
		return nil
	}
	duration, err := time.ParseDuration(value)
	if err != nil {
		return fmt.Errorf("invalid hold %q; use a duration such as 4h, or %s", value, HoldOff)
	}
	if duration <= 0 || duration > MaxHold {
		return fmt.Errorf("hold %s must be more than 0 and at most 24h", value)
	}
	return nil
}

func buildHoldArguments(input HoldInput) []string {
	return cli.NewCommandArguments("playroom", "hold").Positional(input.Name).
		Str("--playhouse", input.Playhouse).
		Str("--for", input.For).
		Flag("--force", input.Force).
		Flag("--force-install", input.ForceInstall).
		Build()
}
