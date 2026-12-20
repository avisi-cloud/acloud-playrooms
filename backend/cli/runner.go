// Package cli runs acloud commands the way a user would type them, by
// executing the installed acloud binary as a child process.
package cli

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/avisi-cloud/acloud-playrooms/backend/tools"
)

// defaultKillDelay is the grace period a cancelled command gets to clean up
// after being interrupted, before it is killed outright.
const (
	defaultKillDelay = 5 * time.Second
	acloudBinaryEnv  = "ACLOUD_BINARY"
)

// Runner executes acloud commands through the installed acloud binary.
type Runner struct {
	// override replaces the binary to execute. Only tests set it.
	override string

	// The resolved binary is cached so a screenful of commands does not search
	// the filesystem repeatedly, but it is forgettable rather than resolved
	// once: saving a path in the settings has to take effect on the next
	// command, not on the next launch.
	resolveMutex sync.Mutex
	resolved     string
	resolveErr   error
	hasResolved  bool

	emitMutex sync.RWMutex
	emitter   Emitter

	killDelay time.Duration

	inflightMutex sync.Mutex
	inflight      map[string]context.CancelFunc
}

// Option configures a Runner.
type Option func(*Runner)

// WithExecutable overrides the acloud binary. Tests use it to point at a fake;
// production resolves acloud from PATH.
func WithExecutable(path string) Option {
	return func(runner *Runner) { runner.override = path }
}

// WithEmitter sets the sink for streaming events.
func WithEmitter(emitter Emitter) Option {
	return func(runner *Runner) { runner.emitter = emitter }
}

// WithKillDelay overrides how long a cancelled command may take to exit.
func WithKillDelay(killDelay time.Duration) Option {
	return func(runner *Runner) { runner.killDelay = killDelay }
}

// New builds a Runner.
func New(options ...Option) *Runner {
	runner := &Runner{
		killDelay: defaultKillDelay,
		inflight:  make(map[string]context.CancelFunc),
	}
	for _, option := range options {
		option(runner)
	}
	return runner
}

// Options tunes a single command run.
type Options struct {
	// OperationID, when set, streams output to the UI under this id and makes the run
	// cancellable. Leave it empty for quick reads such as `list -o json`.
	OperationID string

	// Stdin pre-answers confirmation prompts on commands with no --yes flag.
	Stdin            string
	Environment      []string
	UnsetEnvironment []string
	// RedactOutput masks command-specific fields in activity, captured output and errors.
	RedactOutput func(string) string
}

// Result is what a finished command produced.
type Result struct {
	Stdout          string
	Stderr          string
	StdoutTruncated bool
	StderrTruncated bool
	ExitCode        int
}

// Run executes `acloud <arguments...>` and waits for it to finish. A non-zero
// exit becomes an *ExitError; a cancelled run wraps context.Canceled.
func (runner *Runner) Run(ctx context.Context, arguments []string, options Options) (Result, error) {
	if err := rejectArgumentsTheGUIMustNeverRun(arguments); err != nil {
		return Result{}, err
	}
	binary, err := runner.pathToOwnExecutable()
	if err != nil {
		return Result{}, err
	}

	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	if options.OperationID != "" {
		runner.register(options.OperationID, cancel)
		defer runner.unregister(options.OperationID)
	}

	cmd := exec.CommandContext(ctx, binary, arguments...)
	cmd.Env = []string{}
	for _, assignment := range os.Environ() {
		key, _, _ := strings.Cut(assignment, "=")
		remove := false
		for _, unset := range options.UnsetEnvironment {
			if key == unset {
				remove = true
			}
		}
		if !remove {
			cmd.Env = append(cmd.Env, assignment)
		}
	}
	cmd.Env = append(cmd.Env, options.Environment...)
	if err := tools.ConfigureCommandEnvironment(cmd); err != nil {
		return Result{}, err
	}
	tools.ConfigureVSCodeCommandEnvironment(cmd)
	// Interrupt before killing so the command can run its cleanup.
	cmd.Cancel = func() error { return cmd.Process.Signal(os.Interrupt) }
	cmd.WaitDelay = runner.killDelay
	if options.Stdin != "" {
		cmd.Stdin = strings.NewReader(options.Stdin)
	}

	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return Result{}, fmt.Errorf("capture stdout of %s: %w", PreviewString(arguments), err)
	}
	stderr, err := cmd.StderrPipe()
	if err != nil {
		return Result{}, fmt.Errorf("capture stderr of %s: %w", PreviewString(arguments), err)
	}

	startedAt := time.Now()
	if err := cmd.Start(); err != nil {
		return Result{}, fmt.Errorf("start %s: %w", PreviewString(arguments), err)
	}
	runner.emit(Event{Type: EventStarted, OperationID: options.OperationID, Command: ShellPreview(arguments), StartedAt: startedAt.UTC().Format(time.RFC3339Nano)})

	// Extracted once: every streamed line is checked against these.
	secrets := sensitiveValues(arguments)
	for _, assignment := range options.Environment {
		_, value, _ := strings.Cut(assignment, "=")
		if value != "" {
			secrets = append(secrets, value)
			for _, line := range strings.Split(value, "\n") {
				if line = strings.TrimSuffix(line, "\r"); line != "" {
					secrets = append(secrets, line)
				}
			}
		}
	}

	sort.Slice(secrets, func(i, j int) bool { return len(secrets[i]) > len(secrets[j]) })

	redactLine := func(line string) string {
		line = redactWith(line, secrets)
		if options.RedactOutput != nil {
			return options.RedactOutput(line)
		}
		return line
	}
	var stdoutCapture, stderrCapture boundedBuffer
	var streams sync.WaitGroup
	streams.Add(2)
	go func() {
		defer streams.Done()
		runner.consume(stdout, StreamStdout, options.OperationID, redactLine, &stdoutCapture)
	}()
	go func() {
		defer streams.Done()
		runner.consume(stderr, StreamStderr, options.OperationID, redactLine, &stderrCapture)
	}()
	// Both pipes must be drained before Wait closes them.
	streams.Wait()

	waitErr := cmd.Wait()
	result := Result{
		Stdout: stdoutCapture.String(), Stderr: stderrCapture.String(),
		StdoutTruncated: stdoutCapture.truncated, StderrTruncated: stderrCapture.truncated,
		ExitCode: exitCode(waitErr),
	}

	if len(options.Environment) > 0 {
		result.Stdout = redactWith(result.Stdout, secrets)
		result.Stderr = redactWith(result.Stderr, secrets)
	}
	if options.RedactOutput != nil {
		result.Stdout = options.RedactOutput(result.Stdout)
		result.Stderr = options.RedactOutput(result.Stderr)
	}
	runErr := runner.outcomeOf(ctx, arguments, result, waitErr)
	endedAt := time.Now()
	event := doneEvent(options.OperationID, result.ExitCode, runErr)
	event.StartedAt = startedAt.UTC().Format(time.RFC3339Nano)
	event.EndedAt = endedAt.UTC().Format(time.RFC3339Nano)
	event.DurationMilliseconds = endedAt.Sub(startedAt).Milliseconds()
	runner.emit(event)
	return result, runErr
}

// outcomeOf turns the raw wait error into the error callers should see:
// nothing at all, a cancellation, or the command's own failure.
func (runner *Runner) outcomeOf(ctx context.Context, arguments []string, result Result, waitErr error) error {
	if waitErr == nil {
		return nil
	}
	// A cancelled command also exits non-zero; report the cancellation, since
	// that is the fact the caller acts on.
	if ctxErr := ctx.Err(); ctxErr != nil {
		return fmt.Errorf("%s was cancelled: %w", PreviewString(arguments), ctxErr)
	}
	return &ExitError{Arguments: arguments, ExitCode: result.ExitCode, Stderr: result.Stderr}
}

func doneEvent(operationID string, code int, err error) Event {
	event := Event{Type: EventDone, OperationID: operationID, ExitCode: code}
	if err != nil {
		event.Error = err.Error()
	}
	return event
}

// Cancel stops the in-flight operation with this id, reporting whether one was
// running.
func (runner *Runner) Cancel(operationID string) bool {
	runner.inflightMutex.Lock()
	defer runner.inflightMutex.Unlock()
	cancel, ok := runner.inflight[operationID]
	if ok {
		cancel()
	}
	return ok
}

// SetEmitter wires the UI event sink in. gui calls it once at startup.
func (runner *Runner) SetEmitter(emitter Emitter) {
	runner.emitMutex.Lock()
	defer runner.emitMutex.Unlock()
	runner.emitter = emitter
}

func (runner *Runner) emit(event Event) {
	runner.emitMutex.RLock()
	emitter := runner.emitter
	runner.emitMutex.RUnlock()
	// No emitter is normal: quick reads pass no OperationID, and tests run headless.
	if emitter == nil || event.OperationID == "" {
		return
	}
	emitter(event)
}

func (runner *Runner) register(operationID string, cancel context.CancelFunc) {
	runner.inflightMutex.Lock()
	defer runner.inflightMutex.Unlock()
	runner.inflight[operationID] = cancel
}

func (runner *Runner) unregister(operationID string) {
	runner.inflightMutex.Lock()
	defer runner.inflightMutex.Unlock()
	delete(runner.inflight, operationID)
}

// pathToOwnExecutable resolves the acloud binary, caching the result until
// something invalidates it. See binary.go for the search order and for why PATH
// alone is not enough in a Finder-launched app.
func (runner *Runner) pathToOwnExecutable() (string, error) {
	if runner.override != "" {
		return runner.override, nil
	}
	runner.resolveMutex.Lock()
	defer runner.resolveMutex.Unlock()
	if !runner.hasResolved {
		runner.resolved, _, runner.resolveErr = resolveBinary()
		runner.hasResolved = true
	}
	return runner.resolved, runner.resolveErr
}

// forgetResolvedBinary drops the cached path so the next command resolves
// again. Called after the saved path changes.
func (runner *Runner) forgetResolvedBinary() {
	runner.resolveMutex.Lock()
	defer runner.resolveMutex.Unlock()
	runner.resolved, runner.resolveErr, runner.hasResolved = "", nil, false
}

func exitCode(err error) int {
	if err == nil {
		return 0
	}
	var exit *exec.ExitError
	if errors.As(err, &exit) {
		return exit.ExitCode()
	}
	return -1
}
