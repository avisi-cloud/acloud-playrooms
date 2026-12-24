package playroom

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
	"github.com/avisi-cloud/acloud-playrooms/backend/local"
)

// CreateInput is what the GUI sends for `acloud playroom create`. A blank or
// false field is omitted, except ReadOnly, Privileged and WorkspaceNamespace;
// see the builder.
type CreateInput struct {
	Name                        string
	Playhouse                   string
	Image                       string
	Storage                     string
	CPURequest                  string
	CPULimit                    string
	MemoryRequest               string
	MemoryLimit                 string
	SSHKey                      string
	EnvVars                     []string
	PassGitTokens               bool
	ReadVariablesFromLoginShell bool
	MissingEnvironmentConfirmed []string
	GitRepos                    []string
	Copies                      []string
	Ports                       []string
	ProxyGroup                  string
	Exposure                    Exposure
	// NodePortSSH adds SSH on a NodePort next to the room's own path; acloud refuses it on a nodeport room.
	NodePortSSH  bool
	Capabilities Capabilities
	// CapAdd adds Linux capabilities on top of the Capabilities profile, e.g. NET_ADMIN.
	CapAdd             []string
	Ephemeral          bool
	ReadOnly           bool
	Privileged         bool
	WorkspaceNamespace bool
	NoWait             bool
	WaitTimeout        string
	ForceInstall       bool
	// HTTPProxyImage runs as the room's proxy; the room then reaches the internet only through it.
	HTTPProxyImage string
	// HTTPProxyEnv holds KEY=VAL or bare KEY (read from the host) entries that only the proxy sees.
	HTTPProxyEnv []string
	// HTTPProxyFiles holds LOCAL:PATH entries, mounted read-only in the proxy.
	HTTPProxyFiles []string
	// HTTPProxyCAFile is the certificate of a proxy that inspects HTTPS and already has a CA.
	HTTPProxyCAFile string
	// HTTPProxyGenerateCADir makes acloud generate that CA and put it in this directory of the proxy.
	HTTPProxyGenerateCADir string
	// IdleTimeout is how long the room may be idle before it stops: at least 15m, or "off". Blank keeps acloud's
	// default, and a room with Ephemeral never stops.
	IdleTimeout string
}

// Create runs `acloud playroom create`, streaming its progress to the UI.
func Create(ctx context.Context, operationID string, input CreateInput) error {
	if err := validateCreateInput(input); err != nil {
		return err
	}
	environment, err := local.ResolveEnvironment(ctx, append(slices.Clone(input.EnvVars), input.HTTPProxyEnv...), input.ReadVariablesFromLoginShell)
	if err != nil {
		return err
	}
	if input.PassGitTokens {
		if err := environment.ResolveGitTokens(ctx, input.GitRepos, input.EnvVars); err != nil {
			return err
		}
	}
	unsetEnvironment, err := requireMissingEnvironmentConfirmed(environment, input.MissingEnvironmentConfirmed, "Create")
	if err != nil {
		return err
	}
	_, err = cli.Run(ctx, buildCreateArguments(input), cli.Options{OperationID: operationID, Environment: environment.ChildEnvironment(), UnsetEnvironment: unsetEnvironment})
	return err
}

// validateCreateInput refuses a value acloud would reject, before anything runs.
func validateCreateInput(input CreateInput) error {
	choices := httpProxyChoices{
		Image: input.HTTPProxyImage, Env: input.HTTPProxyEnv, Files: input.HTTPProxyFiles,
		CAFile: input.HTTPProxyCAFile, GenerateCADir: input.HTTPProxyGenerateCADir,
		WorkspaceNamespaceOn: input.WorkspaceNamespace,
	}
	problems := []error{input.Exposure.Validate(), input.Capabilities.Validate(), choices.validate(), validateCreateIdleTimeout(input)}
	if strings.TrimSpace(input.HTTPProxyImage) == "" && (len(nonBlank(input.HTTPProxyEnv)) > 0 || len(nonBlank(input.HTTPProxyFiles)) > 0 ||
		strings.TrimSpace(input.HTTPProxyCAFile) != "" || strings.TrimSpace(input.HTTPProxyGenerateCADir) != "") {
		problems = append(problems, errors.New("the HTTP proxy settings need an HTTP proxy image"))
	}
	return errors.Join(problems...)
}

// requireMissingEnvironmentConfirmed lists the unset host variables and refuses any the user did not confirm.
func requireMissingEnvironmentConfirmed(environment local.Environment, confirmedKeys []string, action string) ([]string, error) {
	unsetEnvironment := []string{}
	for _, presence := range environment.Presence {
		if presence.Set {
			continue
		}
		unsetEnvironment = append(unsetEnvironment, presence.Key)
		if !slices.Contains(confirmedKeys, presence.Key) {
			return nil, fmt.Errorf("%s is not set. %s without it?", presence.Key, action)
		}
	}
	return unsetEnvironment, nil
}

// buildCreateArguments serializes a GUI input into the arguments for
// `acloud playroom create`. Pure serialization — no defaults, no behaviour.
func buildCreateArguments(input CreateInput) []string {
	entries := input.EnvVars
	if input.PassGitTokens {
		entries = append(append([]string{}, entries...), local.GitTokenEnvironmentKeys(input.GitRepos, entries)...)
	}
	return cli.NewCommandArguments("playroom", "create").Positional(input.Name).
		Str("--playhouse", input.Playhouse).
		Str("--image", input.Image).
		Str("--storage", input.Storage).
		Str("--cpu-request", input.CPURequest).
		Str("--cpu-limit", input.CPULimit).
		Str("--memory-request", input.MemoryRequest).
		Str("--memory-limit", input.MemoryLimit).
		Str("--ssh-key", input.SSHKey).
		Repeat("--env", entries).
		Repeat("--git", input.GitRepos).
		Repeat("--copy", input.Copies).
		Repeat("--port", input.Ports).
		Str("--proxy-group", input.ProxyGroup).
		Str("--exposure", string(input.Exposure)).
		Flag("--nodeport-ssh", input.NodePortSSH).
		Str("--capabilities", string(input.Capabilities)).
		Repeat("--cap-add", input.CapAdd).
		Str("--wait-timeout", input.WaitTimeout).
		Flag("--ephemeral", input.Ephemeral).
		Str("--idle-timeout", input.IdleTimeout).
		// These can default to true, so a missing flag would mean "whatever is
		// configured" where the GUI shows a definite on/off toggle.
		Explicit("--read-only", input.ReadOnly).
		Explicit("--privileged", input.Privileged).
		Explicit("--workspace-namespace", input.WorkspaceNamespace).
		Flag("--no-wait", input.NoWait).
		Flag("--force-install", input.ForceInstall).
		Str("--http-proxy-image", input.HTTPProxyImage).
		Repeat("--http-proxy-env", input.HTTPProxyEnv).
		Repeat("--http-proxy-file", input.HTTPProxyFiles).
		Str("--http-proxy-ca", input.HTTPProxyCAFile).
		Str("--http-proxy-generate-ca", input.HTTPProxyGenerateCADir).
		Build()
}
