package config

import (
	"context"
	"regexp"
	"strings"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
)

var credentialStoreItem = regexp.MustCompile(`"(?:[^"\\\n\r]|\\.)*" \(account "(?:[^"\\\n\r]|\\.)*"\)`)

// MoveCredentialsToSystemStore keeps acloud's warnings available after a successful move.
func MoveCredentialsToSystemStore(ctx context.Context, operationID string) ([]string, error) {
	result, err := cli.Run(ctx, moveCredentialsArguments(), cli.Options{
		OperationID:  operationID,
		RedactOutput: redactCredentialStoreItems,
	})
	if err != nil {
		return nil, err
	}
	return credentialStoreWarnings(result.Stderr), nil
}

func credentialStoreWarnings(stderr string) []string {
	warnings := []string{}
	for line := range strings.SplitSeq(stderr, "\n") {
		line = strings.TrimSuffix(line, "\r")
		if strings.HasPrefix(line, "Warning: ") {
			warnings = append(warnings, line)
		}
	}
	return warnings
}

func moveCredentialsArguments() []string {
	return cli.NewCommandArguments("config", "set-credential-store").Positional("system").Build()
}

func redactCredentialStoreItems(output string) string {
	return credentialStoreItem.ReplaceAllString(output, "<redacted item>")
}
