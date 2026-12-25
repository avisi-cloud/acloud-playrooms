package auth

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
	"github.com/avisi-cloud/acloud-playrooms/backend/config"
	"github.com/avisi-cloud/acloud-playrooms/backend/terminal"
)

type LoginOptions struct {
	Force           bool
	InsecureStorage bool
	ExistingContext string
	NewContext      *ContextOptions
}

type ContextOptions struct {
	Name         string
	Organisation string
	APIURL       string
	IssuerURL    string
	ClientID     string
	HTTPProxy    string
}

// Login runs browser login in the user's terminal until acloud reports the outcome.
func Login(ctx context.Context, emulator terminal.Emulator, options LoginOptions) error {
	if err := validateNewContext(ctx, options.NewContext); err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()
	return terminal.RunBrowserLogin(ctx, emulator, buildLoginArguments(options, ""))
}

// LoginWithToken passes the token directly to acloud to keep it out of the terminal.
func LoginWithToken(ctx context.Context, operationID string, options LoginOptions, token string) error {
	token = strings.TrimSpace(token)
	if token == "" || strings.ContainsAny(token, "\r\n") {
		return errors.New("enter a valid personal access token")
	}
	if options.NewContext == nil && strings.TrimSpace(options.ExistingContext) == "" {
		return errors.New("choose the context for the personal access token")
	}
	if err := validateNewContext(ctx, options.NewContext); err != nil {
		return err
	}
	_, err := cli.Run(ctx, buildLoginArguments(options, token), cli.Options{OperationID: operationID})
	return err
}

func validateNewContext(ctx context.Context, options *ContextOptions) error {
	if options == nil {
		return nil
	}
	name := strings.TrimSpace(options.Name)
	if name == "" || strings.TrimSpace(options.Organisation) == "" {
		return errors.New("enter a context name and organisation")
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	contexts, err := config.ListContexts(ctx)
	if err != nil {
		return err
	}
	for _, existing := range contexts {
		if existing.Name == name {
			return fmt.Errorf("a context named %q already exists", name)
		}
	}
	return nil
}

func buildLoginArguments(options LoginOptions, token string) []string {
	arguments := cli.NewCommandArguments("auth", "login").
		Flag("--force", options.Force && token == "").
		Flag("--insecure-storage", options.InsecureStorage).
		Str("--personal-access-token", token)
	if setup := options.NewContext; setup != nil {
		arguments.Flag("--create-context", true).
			Str("--context-name", setup.Name).
			Str("--organisation", setup.Organisation).
			Str("--api-url", setup.APIURL).
			Str("--issuer-url", setup.IssuerURL).
			Str("--client-id", setup.ClientID).
			Str("--http-proxy", setup.HTTPProxy)
	} else {
		arguments.Str("--context", options.ExistingContext)
	}
	return arguments.Build()
}

// Logout clears the credentials on the current context.
func Logout(ctx context.Context, operationID string) error {
	_, err := cli.Run(ctx, []string{"auth", "logout"}, cli.Options{OperationID: operationID})
	return err
}
