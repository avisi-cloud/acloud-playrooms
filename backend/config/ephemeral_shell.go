package config

import (
	"context"
	"fmt"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
)

type EphemeralShellValue string

const (
	EphemeralShellInMemory   EphemeralShellValue = "true"
	EphemeralShellKubeconfig EphemeralShellValue = "false"
	EphemeralShellUnset      EphemeralShellValue = "unset"
)

// UpdateEphemeralShell returns the command preview for the successful change.
func UpdateEphemeralShell(ctx context.Context, operationID string, value EphemeralShellValue, contextName string) (string, error) {
	arguments, err := buildEphemeralShellArguments(value, contextName)
	if err != nil {
		return "", err
	}
	if _, err := cli.Run(ctx, arguments, cli.Options{OperationID: operationID}); err != nil {
		return "", err
	}
	return cli.PreviewString(arguments), nil
}

func buildEphemeralShellArguments(value EphemeralShellValue, contextName string) ([]string, error) {
	arguments := cli.NewCommandArguments("config", "ephemeral-shell")
	switch value {
	case EphemeralShellInMemory, EphemeralShellKubeconfig:
		arguments.Positional(string(value))
	case EphemeralShellUnset:
		arguments.Flag("--unset", true)
	default:
		return nil, fmt.Errorf("invalid ephemeral shell value %q", value)
	}
	return arguments.Str("--context", contextName).Build(), nil
}
