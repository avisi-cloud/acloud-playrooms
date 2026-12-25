package playroom

import (
	"context"
	"errors"
	"strings"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
	"github.com/avisi-cloud/acloud-playrooms/backend/local"
)

// UpdateInput is what the GUI sends for `acloud playroom update`, where an
// omitted flag keeps the current value. Hence the Change* companions.
type UpdateInput struct {
	Name      string
	Playhouse string
	Image     string
	// The resource values accept `none`, which unsets that request or limit.
	// The command refuses a request of `none` while its limit stays a number,
	// since Kubernetes would then reserve the whole limit instead of nothing.
	CPURequest    string
	CPULimit      string
	MemoryRequest string
	MemoryLimit   string
	// Exposure moves a nodeport or portforward playroom onto the tailnet. The
	// command accepts only `tailscale` here, and changes the SSH Service alone,
	// so it applies without a restart.
	Exposure Exposure
	// Storage grows the persistent volume in place; volumes cannot shrink.
	Storage string
	// Capabilities switches the profile; explicit CapAdd additions survive the switch.
	Capabilities   Capabilities
	ChangeReadOnly bool
	ReadOnly       bool
	ChangePorts    bool
	Ports          []string
	// CapAdd replaces the whole set of additions, like Ports.
	ChangeCapAdd bool
	CapAdd       []string
	// Turning NodePortSSH off removes the room's extra NodePort SSH Service.
	ChangeNodePortSSH bool
	NodePortSSH       bool
	// Turning WorkspaceNamespace off deletes that namespace and everything in it.
	ChangeWorkspaceNamespace bool
	WorkspaceNamespace       bool
	Force                    bool
	NoWait                   bool
	WaitTimeout              string
	ForceInstall             bool
	// HTTPProxyImage adds a proxy to the room or switches its image; RemoveHTTPProxy removes the proxy.
	HTTPProxyImage  string
	RemoveHTTPProxy bool
	// The proxy's variables and files replace the whole set, like Ports, and restart only the proxy.
	// A bare KEY is read from the host, so those need the same missing-variable confirmation as create.
	ChangeHTTPProxyEnv          bool
	HTTPProxyEnv                []string
	ReadVariablesFromLoginShell bool
	MissingEnvironmentConfirmed []string
	ChangeHTTPProxyFiles        bool
	HTTPProxyFiles              []string
	// A new CA restarts the room as well as the proxy; the two ways to get one exclude each other.
	HTTPProxyCAFile        string
	HTTPProxyGenerateCADir string
	RemoveHTTPProxyCA      bool
	// IdleTimeout changes how long the room may be idle before it stops: at least 15m, or "off". Blank keeps the
	// current value. It applies without a restart.
	IdleTimeout string
}

// Update runs `acloud playroom update`, streaming its progress to the UI.
func Update(ctx context.Context, operationID string, input UpdateInput) error {
	if err := validateUpdateInput(input); err != nil {
		return err
	}
	environment, err := local.ResolveEnvironment(ctx, httpProxyEnvironmentToResolve(input), input.ReadVariablesFromLoginShell)
	if err != nil {
		return err
	}
	unsetEnvironment, err := requireMissingEnvironmentConfirmed(environment, input.MissingEnvironmentConfirmed, "Update")
	if err != nil {
		return err
	}
	_, err = cli.Run(ctx, buildUpdateArguments(input), cli.Options{OperationID: operationID, Environment: environment.ChildEnvironment(), UnsetEnvironment: unsetEnvironment})
	return err
}

// httpProxyEnvironmentToResolve is the proxy variables the command will read from the host, which only a replaced set does.
func httpProxyEnvironmentToResolve(input UpdateInput) []string {
	if !input.ChangeHTTPProxyEnv {
		return nil
	}
	return input.HTTPProxyEnv
}

// validateUpdateInput refuses a value acloud would reject, before anything runs.
func validateUpdateInput(input UpdateInput) error {
	choices := httpProxyChoices{
		Image: input.HTTPProxyImage, CAFile: input.HTTPProxyCAFile, GenerateCADir: input.HTTPProxyGenerateCADir,
		WorkspaceNamespaceOn: input.ChangeWorkspaceNamespace && input.WorkspaceNamespace,
		IsUpdate:             true,
	}
	if input.ChangeHTTPProxyEnv {
		choices.Env = input.HTTPProxyEnv
	}
	if input.ChangeHTTPProxyFiles {
		choices.Files = input.HTTPProxyFiles
	}
	problems := []error{input.Exposure.Validate(), input.Capabilities.Validate(), choices.validate(), ValidateIdleTimeout(input.IdleTimeout)}
	if input.RemoveHTTPProxy && strings.TrimSpace(input.HTTPProxyImage) != "" {
		problems = append(problems, errors.New("an HTTP proxy cannot be both set and removed"))
	}
	if input.RemoveHTTPProxy && (len(nonBlank(choices.Env)) > 0 || len(nonBlank(choices.Files)) > 0 ||
		strings.TrimSpace(input.HTTPProxyCAFile) != "" || strings.TrimSpace(input.HTTPProxyGenerateCADir) != "") {
		problems = append(problems, errors.New("a removed HTTP proxy cannot also get variables, files or a CA"))
	}
	if input.RemoveHTTPProxyCA && (strings.TrimSpace(input.HTTPProxyCAFile) != "" || strings.TrimSpace(input.HTTPProxyGenerateCADir) != "") {
		problems = append(problems, errors.New("an HTTP proxy CA cannot be both set and removed"))
	}
	return errors.Join(problems...)
}

// buildUpdateArguments serializes a GUI update into the arguments for
// `acloud playroom update`. Pure serialization — no defaults, no behaviour.
func buildUpdateArguments(input UpdateInput) []string {
	arguments := cli.NewCommandArguments("playroom", "update").Positional(input.Name).
		Str("--playhouse", input.Playhouse).
		Str("--image", input.Image).
		Str("--cpu-request", input.CPURequest).
		Str("--cpu-limit", input.CPULimit).
		Str("--memory-request", input.MemoryRequest).
		Str("--memory-limit", input.MemoryLimit).
		Str("--exposure", string(input.Exposure)).
		Str("--storage", input.Storage).
		Str("--capabilities", string(input.Capabilities)).
		Str("--idle-timeout", input.IdleTimeout)

	// The command reads flag.Changed, so send it only when actually toggled.
	if input.ChangeReadOnly {
		arguments.Explicit("--read-only", input.ReadOnly)
	}
	if input.ChangePorts {
		arguments.Add(replacementArguments("--port", input.Ports)...)
	}
	if input.ChangeCapAdd {
		arguments.Add(replacementArguments("--cap-add", input.CapAdd)...)
	}
	if input.ChangeNodePortSSH {
		arguments.Explicit("--nodeport-ssh", input.NodePortSSH)
	}
	if input.ChangeWorkspaceNamespace {
		arguments.Explicit("--workspace-namespace", input.WorkspaceNamespace)
	}

	if input.RemoveHTTPProxy {
		arguments.Str("--http-proxy-image", httpProxyNone)
	} else {
		arguments.Str("--http-proxy-image", input.HTTPProxyImage)
	}
	if input.ChangeHTTPProxyEnv {
		arguments.Add(replacementArguments("--http-proxy-env", input.HTTPProxyEnv)...)
	}
	if input.ChangeHTTPProxyFiles {
		arguments.Add(replacementArguments("--http-proxy-file", input.HTTPProxyFiles)...)
	}
	if input.RemoveHTTPProxyCA {
		arguments.Str("--http-proxy-ca", httpProxyNone)
	} else {
		arguments.Str("--http-proxy-ca", input.HTTPProxyCAFile)
	}
	arguments.Str("--http-proxy-generate-ca", input.HTTPProxyGenerateCADir)

	return arguments.
		Str("--wait-timeout", input.WaitTimeout).
		Flag("--force", input.Force).
		Flag("--no-wait", input.NoWait).
		Flag("--force-install", input.ForceInstall).
		Build()
}

// replacementArguments renders a replacement for a repeatable flag such as
// --port or --cap-add. Each replaces the whole set, and the command spells
// "remove them all" as the literal value `none`.
func replacementArguments(flag string, values []string) []string {
	var arguments []string
	for _, value := range values {
		if strings.TrimSpace(value) != "" {
			arguments = append(arguments, flag, strings.TrimSpace(value))
		}
	}
	if len(arguments) == 0 {
		return []string{flag, "none"}
	}
	return arguments
}
