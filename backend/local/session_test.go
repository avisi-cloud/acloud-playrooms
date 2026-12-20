package local

import (
	"os"
	"path/filepath"
	"testing"
)

// configFile writes a config the CLI can load, optionally carrying a
// credential. Callers point ACLOUDCONFIG at it, never at the real file.
func writeTestConfigFile(t *testing.T, token string) string {
	t.Helper()
	user := "{}"
	if token != "" {
		user = `{personal-access-token: {token: "` + token + `"}}`
	}
	body := `configVersion: v1
current-context: demo
contexts:
  - name: demo
    context: {api: demo-api, user: demo-user, organisation: avisi}
apis:
  - name: demo-api
    api: {endpoint: "https://example.invalid"}
users:
  - name: demo-user
    user: ` + user + "\n"

	path := filepath.Join(t.TempDir(), ".acloud.yaml")
	if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}
	return path
}

// The login hand-off depends on this: `auth login` writes the credential from a
// terminal, and the GUI polls IsLoggedIn to notice.
func TestIsLoggedInSeesACredentialWrittenAfterStartup(t *testing.T) {
	path := writeTestConfigFile(t, "")
	t.Setenv("ACLOUDCONFIG", path)

	if IsLoggedIn() {
		t.Fatal("expected signed out while the config carries no token")
	}

	// What the terminal login does, from the GUI's point of view.
	withToken := writeTestConfigFile(t, "a-real-token")
	body, err := os.ReadFile(withToken)
	if err != nil {
		t.Fatalf("read config: %v", err)
	}
	if err := os.WriteFile(path, body, 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	if !IsLoggedIn() {
		t.Fatal("a credential written after startup was not noticed")
	}
}

// A first-time user has no config file, and CurrentContext() would exit the
// process — for a desktop app, the window vanishing at launch.
func TestIsLoggedInSurvivesAMachineThatHasNeverRunAcloud(t *testing.T) {
	t.Setenv("ACLOUDCONFIG", filepath.Join(t.TempDir(), "does-not-exist.yaml"))

	if IsLoggedIn() {
		t.Fatal("expected signed out with no config file")
	}
}

// The same path, but for a config file that exists and names no context.
func TestIsLoggedInSurvivesAConfigWithNoCurrentContext(t *testing.T) {
	path := filepath.Join(t.TempDir(), ".acloud.yaml")
	if err := os.WriteFile(path, []byte("configVersion: v1\n"), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}
	t.Setenv("ACLOUDCONFIG", path)

	if IsLoggedIn() {
		t.Fatal("expected signed out with no current context")
	}
}

// CachedPlayhouse has to follow the same file, because the user can switch
// playhouse from their terminal while the GUI is open.
func TestCachedPlayhouseReadsTheCurrentFile(t *testing.T) {
	path := filepath.Join(t.TempDir(), ".acloud.yaml")
	t.Setenv("ACLOUDCONFIG", path)

	body := `configVersion: v1
current-context: demo
contexts:
  - name: demo
    context: {api: demo-api, user: demo-user, organisation: avisi}
apis:
  - name: demo-api
    api: {endpoint: "https://example.invalid"}
users:
  - name: demo-user
    user: {}
cache:
  last-playhouse:
    playhouse: playhouse-demo
`
	if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	if actual := CachedPlayhouse(); actual != "playhouse-demo" {
		t.Fatalf("CachedPlayhouse() = %q, want %q", actual, "playhouse-demo")
	}
}

func writeTestConfigWithUser(t *testing.T, userYAML string) {
	t.Helper()
	body := `configVersion: v1
current-context: demo
contexts:
  - name: demo
    context: {api: demo-api, user: demo-user, organisation: avisi}
apis:
  - name: demo-api
    api: {endpoint: "https://example.invalid"}
users:
  - name: demo-user
    user:
` + userYAML
	path := filepath.Join(t.TempDir(), ".acloud.yaml")
	if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}
	t.Setenv("ACLOUDCONFIG", path)
}

// acloud 0.42 keeps only item names in the yaml, so the names alone must count.
func TestIsLoggedInReadsPlainValuesAndCredentialStoreItemNames(t *testing.T) {
	tests := []struct {
		name string
		user string
		want bool
	}{
		{"plain oidc tokens (old format)", `
      oidc:
        cache: {access-token: a, refresh-token: r}
`, true},
		{"plain personal access token (old format)", `
      personal-access-token: {token: t}
`, true},
		{"item names for oidc", `
      oidc:
        cache:
          credential-store-access-token: acloud-demo.access-token
          credential-store-refresh-token: acloud-demo.refresh-token
`, true},
		{"item name for personal access token", `
      personal-access-token:
        credential-store-personal-access-token: acloud-demo.personal-access-token
`, true},
		{"insecure storage with plain tokens", `
      oidc:
        cache: {access-token: a, refresh-token: r}
      insecure-storage: true
`, true},
		{"insecure storage set after the login still uses the item names", `
      oidc:
        cache:
          credential-store-access-token: acloud-demo.access-token
          credential-store-refresh-token: acloud-demo.refresh-token
      insecure-storage: true
`, true},
		{"only the access token name", `
      oidc:
        cache:
          credential-store-access-token: acloud-demo.access-token
`, false},
		{"access token name and plain refresh token", `
      oidc:
        cache:
          credential-store-access-token: acloud-demo.access-token
          refresh-token: r
`, true},
		{"signed out after logout removed the names", `
      oidc:
        cache: {}
`, false},
		{"empty user", ` {}
`, false},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			writeTestConfigWithUser(t, test.user)
			if actual := IsLoggedIn(); actual != test.want {
				t.Fatalf("IsLoggedIn() = %v, want %v", actual, test.want)
			}
		})
	}
}
