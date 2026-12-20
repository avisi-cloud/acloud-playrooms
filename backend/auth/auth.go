package auth

import (
	"context"
	"time"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
	"github.com/avisi-cloud/acloud-playrooms/backend/terminal"
)

// LoginOptions are the choices the user can make for a login; the zero value is a plain `acloud auth login`.
type LoginOptions struct {
	// InsecureStorage keeps the credentials in plain text in the acloud config file, for a system without a credential store.
	InsecureStorage bool
}

// Login opens a terminal running `acloud auth login`.
func Login(ctx context.Context, emulator terminal.Emulator, options LoginOptions) error {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()
	return terminal.RunBrowserLogin(ctx, emulator, buildLoginArguments(options))
}

func buildLoginArguments(options LoginOptions) []string {
	return cli.NewCommandArguments("auth", "login").Flag("--insecure-storage", options.InsecureStorage).Build()
}

// Logout clears the credentials on the current context.
func Logout(ctx context.Context, operationID string) error {
	_, err := cli.Run(ctx, []string{"auth", "logout"}, cli.Options{OperationID: operationID})
	return err
}
