package config

import (
	"context"
	"errors"
	"strings"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
)

// ErrPlayhouseCommandsMissing means this acloud has no `config current-playhouse` / `use-playhouse`.
var ErrPlayhouseCommandsMissing = errors.New("this acloud has no `config current-playhouse` command")

// CurrentPlayhouse runs `acloud config current-playhouse`; empty means acloud has none set.
func CurrentPlayhouse(ctx context.Context) (string, error) {
	result, err := cli.Run(ctx, buildCurrentPlayhouseArguments(), cli.Options{})
	if err != nil {
		return "", describePlayhouseCommandFailure(err)
	}
	return strings.TrimSpace(result.Stdout), nil
}

// UsePlayhouse runs `acloud config use-playhouse <slug>` quietly, without an operation id.
func UsePlayhouse(ctx context.Context, slug string) error {
	_, err := cli.Run(ctx, buildUsePlayhouseArguments(slug), cli.Options{})
	return describePlayhouseCommandFailure(err)
}

func buildCurrentPlayhouseArguments() []string {
	return cli.NewCommandArguments("config", "current-playhouse").Build()
}

func buildUsePlayhouseArguments(slug string) []string {
	return cli.NewCommandArguments("config", "use-playhouse").Positional(slug).Build()
}

// describePlayhouseCommandFailure recognises cobra's answer to a command an older acloud lacks.
func describePlayhouseCommandFailure(err error) error {
	var exitError *cli.ExitError
	if errors.As(err, &exitError) && strings.Contains(exitError.Stderr, "unknown command") {
		return ErrPlayhouseCommandsMissing
	}
	return err
}
