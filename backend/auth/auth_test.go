package auth

import (
	"context"
	"slices"
	"strings"
	"testing"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli/clitest"
)

func TestLoginArguments(t *testing.T) {
	tests := []struct {
		name    string
		options LoginOptions
		token   string
		want    []string
	}{
		{name: "default", want: []string{"auth", "login"}},
		{name: "plain text", options: LoginOptions{InsecureStorage: true}, want: []string{"auth", "login", "--insecure-storage"}},
		{name: "force browser login", options: LoginOptions{Force: true}, want: []string{"auth", "login", "--force"}},
		{
			name:    "browser login for a new context",
			options: LoginOptions{NewContext: &ContextOptions{Name: "new", Organisation: "demo"}},
			want:    []string{"auth", "login", "--create-context", "--context-name", "new", "--organisation", "demo"},
		},
		{
			name: "new context with token and advanced options",
			options: LoginOptions{
				InsecureStorage: true,
				NewContext: &ContextOptions{
					Name: "new", Organisation: "demo", APIURL: "https://api.example.test",
					IssuerURL: "https://id.example.test", ClientID: "cli", HTTPProxy: "http://proxy.example.test",
				},
			},
			token: "test-pat",
			want: []string{
				"auth", "login", "--insecure-storage", "--personal-access-token", "test-pat",
				"--create-context", "--context-name", "new", "--organisation", "demo",
				"--api-url", "https://api.example.test", "--issuer-url", "https://id.example.test",
				"--client-id", "cli", "--http-proxy", "http://proxy.example.test",
			},
		},
		{
			name:    "existing context with token",
			options: LoginOptions{ExistingContext: "existing"},
			token:   "test-pat",
			want:    []string{"auth", "login", "--personal-access-token", "test-pat", "--context", "existing"},
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if got := buildLoginArguments(test.options, test.token); !slices.Equal(got, test.want) {
				t.Errorf("arguments = %q, want %q", got, test.want)
			}
		})
	}
}

func TestAddingContextRefusesToReplaceExistingContext(t *testing.T) {
	clitest.FakeAcloud(t, `[{"name":"existing","organisation":"demo"}]`)
	err := validateNewContext(context.Background(), &ContextOptions{Name: " existing ", Organisation: "demo"})
	if err == nil || !strings.Contains(err.Error(), "already exists") {
		t.Fatalf("got %v, want the duplicate context error", err)
	}
	if err := validateNewContext(context.Background(), &ContextOptions{Name: "new", Organisation: "demo"}); err != nil {
		t.Fatal(err)
	}
}
