package local

import (
	"encoding/base64"
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func testAccessToken(email string) string {
	payload := base64.RawURLEncoding.EncodeToString([]byte(`{"email":"` + email + `"}`))
	return "header." + payload + ".signature"
}

const itemNamesUser = `
      oidc:
        cache:
          credential-store-access-token: acloud-demo.access-token
          credential-store-refresh-token: acloud-demo.refresh-token
`

func plainTokenUser(email string) string {
	return `
      oidc:
        cache: {access-token: ` + testAccessToken(email) + `, refresh-token: r}
`
}

func ownRooms(owners ...string) func() ([]string, error) {
	return func() ([]string, error) { return owners, nil }
}

func failingRooms() func() ([]string, error) {
	return func() ([]string, error) { return nil, errors.New("no playhouse") }
}

func reportsNoEmail() (string, error) { return "", ErrAcloudReportsNoEmail }

func testSources(t *testing.T) UserEmailSources {
	t.Helper()
	return UserEmailSources{
		AskAcloud:            reportsNoEmail,
		RememberedEmailsPath: filepath.Join(t.TempDir(), "gui-user-email.json"),
	}
}

func TestResolveUserEmailAsksAcloudFirst(t *testing.T) {
	writeTestConfigWithUser(t, plainTokenUser("token@example.com"))
	sources := testSources(t)
	sources.AskAcloud = func() (string, error) { return "acloud@example.com", nil }
	sources.ReadOwnRoomOwners = ownRooms("rooms@example.com")

	email, err := ResolveUserEmail(sources)
	if err != nil || email != "acloud@example.com" {
		t.Fatalf("ResolveUserEmail() = %q, %v", email, err)
	}
}

func TestResolveUserEmailReadsAPlainTokenWhenAcloudReportsNothing(t *testing.T) {
	writeTestConfigWithUser(t, plainTokenUser("token@example.com"))
	sources := testSources(t)
	sources.ReadOwnRoomOwners = ownRooms("rooms@example.com")

	email, err := ResolveUserEmail(sources)
	if err != nil || email != "token@example.com" {
		t.Fatalf("ResolveUserEmail() = %q, %v", email, err)
	}
}

func TestResolveUserEmailKeepsAnEmailAcrossTheMoveToTheCredentialStore(t *testing.T) {
	sources := testSources(t)
	writeTestConfigWithUser(t, plainTokenUser("token@example.com"))
	if _, err := ResolveUserEmail(sources); err != nil {
		t.Fatal(err)
	}

	// acloud moves the token out of the yaml.
	writeTestConfigWithUser(t, itemNamesUser)
	sources.ReadOwnRoomOwners = ownRooms("rooms@example.com")
	email, err := ResolveUserEmail(sources)
	if err != nil || email != "token@example.com" {
		t.Fatalf("ResolveUserEmail() = %q, %v", email, err)
	}
}

func TestResolveUserEmailFallsBackToTheOwnerOfYourRoomsAndRemembersIt(t *testing.T) {
	writeTestConfigWithUser(t, itemNamesUser)
	sources := testSources(t)
	sources.ReadOwnRoomOwners = ownRooms("", "rooms@example.com")

	email, err := ResolveUserEmail(sources)
	if err != nil || email != "rooms@example.com" {
		t.Fatalf("ResolveUserEmail() = %q, %v", email, err)
	}

	// Remembered: no room is needed the second time.
	sources.ReadOwnRoomOwners = failingRooms()
	email, err = ResolveUserEmail(sources)
	if err != nil || email != "rooms@example.com" {
		t.Fatalf("remembered ResolveUserEmail() = %q, %v", email, err)
	}
}

func TestResolveUserEmailPrefersARememberedEmailOverRooms(t *testing.T) {
	sources := testSources(t)
	writeTestConfigWithUser(t, plainTokenUser("token@example.com"))
	if _, err := ResolveUserEmail(sources); err != nil {
		t.Fatal(err)
	}
	writeTestConfigWithUser(t, itemNamesUser)
	asked := false
	sources.ReadOwnRoomOwners = func() ([]string, error) {
		asked = true
		return []string{"rooms@example.com"}, nil
	}

	email, _ := ResolveUserEmail(sources)
	if email != "token@example.com" || asked {
		t.Fatalf("email = %q, rooms asked = %v", email, asked)
	}
}

func TestResolveUserEmailNeverReturnsTheUserName(t *testing.T) {
	writeTestConfigWithUser(t, itemNamesUser)
	tests := map[string]func() ([]string, error){
		"no room lister":      nil,
		"no rooms":            ownRooms(),
		"rooms without owner": ownRooms(""),
		"listing fails":       failingRooms(),
	}
	for name, lister := range tests {
		t.Run(name, func(t *testing.T) {
			sources := testSources(t)
			sources.ReadOwnRoomOwners = lister
			email, err := ResolveUserEmail(sources)
			if !errors.Is(err, ErrUserEmailUnknown) || email != "" {
				t.Fatalf("ResolveUserEmail() = %q, %v", email, err)
			}
		})
	}
	if name := CurrentUserName(); name != "demo-user" {
		t.Fatalf("CurrentUserName() = %q", name)
	}
}

func TestResolveUserEmailDoesNotRememberWhatItCouldNotFind(t *testing.T) {
	writeTestConfigWithUser(t, itemNamesUser)
	sources := testSources(t)
	if _, err := ResolveUserEmail(sources); err == nil {
		t.Fatal("expected an error")
	}
	if _, err := os.Stat(sources.RememberedEmailsPath); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("remembered file exists: %v", err)
	}
}

func TestResolveUserEmailRemembersWhatAcloudReports(t *testing.T) {
	writeTestConfigWithUser(t, itemNamesUser)
	sources := testSources(t)
	sources.AskAcloud = func() (string, error) { return "acloud@example.com", nil }
	if _, err := ResolveUserEmail(sources); err != nil {
		t.Fatal(err)
	}

	sources.AskAcloud = reportsNoEmail
	email, err := ResolveUserEmail(sources)
	if err != nil || email != "acloud@example.com" {
		t.Fatalf("ResolveUserEmail() = %q, %v", email, err)
	}
}

func TestForgetRememberedUserEmailOnlyDropsTheCurrentContext(t *testing.T) {
	sources := testSources(t)
	writeTestConfigWithUser(t, plainTokenUser("token@example.com"))
	if _, err := ResolveUserEmail(sources); err != nil {
		t.Fatal(err)
	}
	other := rememberedEmailStore{path: sources.RememberedEmailsPath}
	other.remember(signedInIdentity{ContextName: "other", APIURL: "https://other.invalid", UserName: "other-user"}, "other@example.com")

	writeTestConfigWithUser(t, itemNamesUser)
	if err := ForgetRememberedUserEmail(sources); err != nil {
		t.Fatal(err)
	}
	if _, err := ResolveUserEmail(sources); !errors.Is(err, ErrUserEmailUnknown) {
		t.Fatalf("expected the email to be forgotten, got %v", err)
	}
	entries, err := other.read()
	if err != nil || len(entries) != 1 || entries[0].Email != "other@example.com" {
		t.Fatalf("entries = %+v, %v", entries, err)
	}
}

func TestResolveUserEmailForgetsAnEmailWhenTheContextUserChanges(t *testing.T) {
	sources := testSources(t)
	writeTestConfigWithUser(t, plainTokenUser("token@example.com"))
	if _, err := ResolveUserEmail(sources); err != nil {
		t.Fatal(err)
	}

	changed := `configVersion: v1
current-context: demo
contexts:
  - name: demo
    context: {api: demo-api, user: new-user, organisation: avisi}
apis:
  - name: demo-api
    api: {endpoint: "https://example.invalid"}
users:
  - name: new-user
    user:
` + itemNamesUser
	path := filepath.Join(t.TempDir(), ".acloud.yaml")
	if err := os.WriteFile(path, []byte(changed), 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("ACLOUDCONFIG", path)

	if _, err := ResolveUserEmail(sources); !errors.Is(err, ErrUserEmailUnknown) {
		t.Fatalf("expected an unknown email for the new user, got %v", err)
	}
	entries, err := rememberedEmailStore{path: sources.RememberedEmailsPath}.read()
	if err != nil || len(entries) != 0 {
		t.Fatalf("stale entry kept: %+v, %v", entries, err)
	}
}

func TestResolveUserEmailSkipsTheRoomsWhenNoListerIsGiven(t *testing.T) {
	writeTestConfigWithUser(t, itemNamesUser)
	sources := testSources(t)
	if _, err := ResolveUserEmail(sources); !errors.Is(err, ErrUserEmailUnknown) {
		t.Fatalf("got %v", err)
	}
}

func TestForgetRememberedUserEmailIfSignedOutCoversATerminalSignOut(t *testing.T) {
	sources := testSources(t)
	writeTestConfigWithUser(t, plainTokenUser("token@example.com"))
	if _, err := ResolveUserEmail(sources); err != nil {
		t.Fatal(err)
	}

	writeTestConfigWithUser(t, itemNamesUser)
	ForgetRememberedUserEmailIfSignedOut(sources)
	if email, err := ResolveUserEmail(sources); err != nil || email != "token@example.com" {
		t.Fatalf("a signed-in context lost its email: %q, %v", email, err)
	}

	writeTestConfigWithUser(t, `
      oidc:
        cache: {}
`)
	ForgetRememberedUserEmailIfSignedOut(sources)
	writeTestConfigWithUser(t, itemNamesUser)
	if _, err := ResolveUserEmail(sources); !errors.Is(err, ErrUserEmailUnknown) {
		t.Fatalf("expected the email to be forgotten after the sign-out, got %v", err)
	}
}

func TestThrottleRoomOwnerLookupsRunsTheLookupOncePerInterval(t *testing.T) {
	calls := 0
	lookup := func() ([]string, error) {
		calls++
		return nil, errors.New("no playhouse")
	}
	throttled := ThrottleRoomOwnerLookups(lookup, time.Hour)
	for range 5 {
		if _, err := throttled(); err == nil {
			t.Fatal("expected the lookup's error to be returned")
		}
	}
	if calls != 1 {
		t.Fatalf("lookup ran %d times, want 1", calls)
	}

	unthrottled := ThrottleRoomOwnerLookups(lookup, 0)
	_, _ = unthrottled()
	_, _ = unthrottled()
	if calls != 3 {
		t.Fatalf("lookup ran %d times with no interval, want 3", calls)
	}
}
