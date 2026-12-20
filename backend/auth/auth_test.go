package auth

import (
	"slices"
	"testing"
)

func TestLoginArguments(t *testing.T) {
	if got, want := buildLoginArguments(LoginOptions{}), []string{"auth", "login"}; !slices.Equal(got, want) {
		t.Errorf("default login = %q, want %q: the flag stays off unless asked for", got, want)
	}
	if got, want := buildLoginArguments(LoginOptions{InsecureStorage: true}), []string{"auth", "login", "--insecure-storage"}; !slices.Equal(got, want) {
		t.Errorf("plain-text login = %q, want %q", got, want)
	}
}
