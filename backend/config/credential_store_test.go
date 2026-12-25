package config

import (
	"slices"
	"testing"
)

func TestMoveCredentialsArguments(t *testing.T) {
	want := []string{"config", "set-credential-store", "system"}
	if got := moveCredentialsArguments(); !slices.Equal(got, want) {
		t.Errorf("arguments = %q, want %q", got, want)
	}
}

func TestCredentialStoreWarningsPreserveTextAndHideItemNames(t *testing.T) {
	unusedUserWarning := `Warning: user "unused" still has credentials in plain text in the config file, but no context uses it; remove that user from the config file.`
	deleteItemWarning := `Warning: could not delete the old item "acloud-old" (account "old@example.test/access-token") from the macOS keychain: locked`
	stderr := "Moved the personal access token of context demo.\n" + unusedUserWarning + "\n" + deleteItemWarning + "\n"
	want := []string{
		unusedUserWarning,
		"Warning: could not delete the old item <redacted item> from the macOS keychain: locked",
	}
	if got := credentialStoreWarnings(redactCredentialStoreItems(stderr)); !slices.Equal(got, want) {
		t.Errorf("warnings = %q, want %q", got, want)
	}
}
