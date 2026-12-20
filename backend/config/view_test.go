package config

import (
	"context"
	"strings"
	"testing"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli/clitest"
)

func TestViewReturnsConfigWithCredentialStoreNames(t *testing.T) {
	const output = "current-context: development\nusers:\n  - user:\n      token: <omitted>\n      credential-store-access-token: development-access\n"
	clitest.FakeAcloud(t, output)

	got, err := View(context.Background())
	if err != nil || got != strings.TrimSuffix(output, "\n") {
		t.Fatalf("View() = %q, %v", got, err)
	}
}

func TestSafeConfigViewRejectsUnmaskedCredentials(t *testing.T) {
	for _, key := range []string{"access-token", "refresh-token", "client-secret", "token"} {
		t.Run(key, func(t *testing.T) {
			got, err := safeConfigView("users:\n  - user:\n      " + key + ": sample-credential")
			if got != "" || err == nil || strings.Contains(err.Error(), "sample-credential") {
				t.Fatalf("safeConfigView() = %q, %v, want an error without the credential", got, err)
			}
		})
	}
}

func TestSafeConfigViewRejectsUnexpectedOutput(t *testing.T) {
	for _, output := range []string{"", "some plain text", "config: [", "users: []\n---\ntoken: sample-credential"} {
		if got, err := safeConfigView(output); got != "" || err == nil {
			t.Errorf("safeConfigView(%q) = %q, %v, want an error", output, got, err)
		}
	}
}
