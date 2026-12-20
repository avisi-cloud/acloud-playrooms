package local

import (
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
)

func TestReadCredentialStorage(t *testing.T) {
	tests := []struct {
		name, user string
		want       CredentialStorageKind
	}{
		{"signed out", "      insecure-storage: false\n", CredentialStorageSignedOut},
		{"signed out with old choice", "      insecure-storage: true\n", CredentialStorageSignedOut},
		{"plaintext PAT", "      personal-access-token: {token: private-value}\n", CredentialStoragePlainText},
		{"plaintext OIDC", "      oidc: {cache: {refresh-token: private-value}}\n", CredentialStoragePlainText},
		{"plaintext OIDC by choice", "      insecure-storage: true\n      oidc: {cache: {access-token: private-value}}\n", CredentialStoragePlainTextChoice},
		{"plaintext client secret", "      oidc: {config: {client-secret: private-value}}\n", CredentialStoragePlainText},
		{"stored client secret", "      oidc: {config: {credential-store-client-secret: private-item-name}}\n", CredentialStorageSystem},
		{"stored PAT", "      personal-access-token: {credential-store-personal-access-token: private-item-name}\n", CredentialStorageSystem},
		{"stored OIDC", "      oidc: {cache: {credential-store-refresh-token: private-item-name}}\n", CredentialStorageSystem},
		{"legacy plaintext alongside an item", "      oidc: {cache: {access-token: private-value, credential-store-refresh-token: private-item-name}}\n", CredentialStoragePlainText},
		{"item despite plaintext choice", "      insecure-storage: true\n      oidc: {cache: {credential-store-access-token: private-item-name}}\n", CredentialStorageSystem},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			writeTestConfigWithUser(t, test.user)
			overview, err := ReadCredentialStorage([]string{"demo", "missing"})
			if err != nil {
				t.Fatal(err)
			}
			if len(overview.Contexts) != 2 || overview.Contexts[0].Storage != test.want ||
				overview.Contexts[1].Storage != CredentialStorageUnknown {
				t.Fatalf("got %+v, want %q and unknown", overview.Contexts, test.want)
			}
			encoded, err := json.Marshal(overview)
			if err != nil || strings.Contains(string(encoded), "private-") {
				t.Fatalf("overview includes a secret or item identifier: %s (%v)", encoded, err)
			}
		})
	}
}

func TestReadCredentialStorageWithoutAConfig(t *testing.T) {
	t.Setenv("ACLOUDCONFIG", filepath.Join(t.TempDir(), "not-created.yaml"))
	overview, err := ReadCredentialStorage([]string{"default"})
	if err != nil || len(overview.Contexts) != 1 || overview.Contexts[0].Storage != CredentialStorageSignedOut {
		t.Fatalf("got %+v (%v), want default context signed out", overview, err)
	}
}

func TestCredentialStoreName(t *testing.T) {
	for goos, name := range map[string]string{
		"darwin": "macOS keychain", "linux": "Secret Service", "windows": "Windows Credential Manager", "other": "",
	} {
		if got := credentialStoreName(goos); got != name {
			t.Errorf("%s store = %q, want %q", goos, got, name)
		}
	}
}
