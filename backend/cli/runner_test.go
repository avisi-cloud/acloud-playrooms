package cli

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/avisi-cloud/acloud-playrooms/backend/tools"
)

// The runner re-executes the acloud binary, so these tests re-execute the test
// binary instead: with this set, TestMain behaves like a command.
const fakeScriptEnv = "ACLOUD_CLI_RUNNER_FAKE"

func TestMain(m *testing.M) {
	if script := os.Getenv(fakeScriptEnv); script != "" {
		runFakeCommand(script)
		return
	}
	os.Exit(m.Run())
}

func runFakeCommand(script string) {
	switch script {
	case "environment":
		if os.Getenv("FORWARDED_DEMO") != "private-forwarded-value\nsecond-private-part" || os.Getenv("UNREQUESTED_DEMO") != "" {
			os.Exit(9)
		}
		fmt.Fprintln(os.Stdout, os.Getenv("FORWARDED_DEMO"))
		fmt.Fprintln(os.Stderr, "Error: "+os.Getenv("FORWARDED_DEMO"))
		os.Exit(3)
	case "large-stdout", "large-stderr", "exact-limit":
		output := os.Stdout
		if script == "large-stderr" {
			output = os.Stderr
		}
		fmt.Fprint(output, strings.Repeat(strings.Repeat("x", 4095)+"\n", maxCapture/4096))
		if script != "exact-limit" {
			fmt.Fprint(output, "x\n")
		}
		os.Exit(0)
	case "large-json-stdout", "large-json-stderr":
		fmt.Fprint(os.Stdout, "[]")
		output := os.Stdout
		if script == "large-json-stderr" {
			output = os.Stderr
		}
		fmt.Fprint(output, strings.Repeat(" ", maxCapture+1))
		os.Exit(0)
	case "long-line":
		fmt.Fprintln(os.Stdout, strings.Repeat("x", maxLine+1))
		fmt.Fprintln(os.Stdout, strings.Repeat("y", maxLine+1))
		fmt.Fprintln(os.Stdout, "after long lines")
		os.Exit(0)
	case "ok":
		fmt.Fprintln(os.Stdout, "resolved playhouse")
		fmt.Fprintln(os.Stderr, "a warning")
		fmt.Fprintln(os.Stdout, "done")
		os.Exit(0)
	case "json":
		fmt.Fprint(os.Stdout, `[{"Name":"demo"}]`)
		os.Exit(0)
	case "tool-path":
		fmt.Fprint(os.Stdout, os.Getenv("PATH"))
		os.Exit(0)
	case "fail":
		fmt.Fprintln(os.Stderr, "resolving playhouse")
		fmt.Fprintln(os.Stderr, `Error: playhouse "nope" not found`)
		os.Exit(3)
	case "silent-fail":
		os.Exit(4)
	case "sleep":
		time.Sleep(30 * time.Second)
		os.Exit(0)
	case "stdin":
		data, _ := io.ReadAll(os.Stdin)
		fmt.Fprintf(os.Stdout, "answered:%s", strings.TrimSpace(string(data)))
		os.Exit(0)
	}
	fmt.Fprintf(os.Stderr, "unknown fake script %q\n", script)
	os.Exit(99)
}

func TestRunnerPassesTheSavedTailscalePathToAcloud(t *testing.T) {
	homeDirectory := t.TempDir()
	t.Setenv("HOME", homeDirectory)
	t.Setenv("XDG_CONFIG_HOME", filepath.Join(homeDirectory, ".config"))
	binaryPath := filepath.Join(t.TempDir(), "chosen-tailscale")
	if err := os.WriteFile(binaryPath, []byte("#!/bin/sh\nprintf '1.104.2\\n'\n"), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := tools.SaveTailscaleBinary(binaryPath); err != nil {
		t.Fatal(err)
	}
	runner := fakeRunner(t, "tool-path")
	result, err := runner.Run(context.Background(), []string{"version"}, Options{})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(result.Stdout, tools.TailscaleCommandDirectory()+string(os.PathListSeparator)) {
		t.Fatalf("missing Tailscale command directory in %q", result.Stdout)
	}
}

// fakeRunner returns a Runner that re-executes this test binary running the
// named script.
func fakeRunner(t *testing.T, script string, options ...Option) *Runner {
	t.Helper()
	t.Setenv(fakeScriptEnv, script)
	return New(append([]Option{WithExecutable(os.Args[0])}, options...)...)
}

type eventRecorder struct {
	mutex  sync.Mutex
	events []Event
}

func (eventRecorder *eventRecorder) emit(event Event) {
	eventRecorder.mutex.Lock()
	defer eventRecorder.mutex.Unlock()
	eventRecorder.events = append(eventRecorder.events, event)
}

func (eventRecorder *eventRecorder) snapshot() []Event {
	eventRecorder.mutex.Lock()
	defer eventRecorder.mutex.Unlock()
	return append([]Event(nil), eventRecorder.events...)
}

func eventually(t *testing.T, check func() bool) bool {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		if check() {
			return true
		}
		time.Sleep(10 * time.Millisecond)
	}
	return false
}

func TestExecutableCanComeFromEnvironment(t *testing.T) {
	t.Setenv(acloudBinaryEnv, "/tmp/dev-acloud")

	got, err := New().pathToOwnExecutable()
	if err != nil {
		t.Fatalf("pathToOwnExecutable() error = %v, want nil", err)
	}
	if got != "/tmp/dev-acloud" {
		t.Fatalf("pathToOwnExecutable() = %q, want env value", got)
	}
}

func TestExecutableOverrideWinsOverEnvironment(t *testing.T) {
	t.Setenv(acloudBinaryEnv, "/tmp/dev-acloud")

	got, err := New(WithExecutable("/tmp/test-acloud")).pathToOwnExecutable()
	if err != nil {
		t.Fatalf("pathToOwnExecutable() error = %v, want nil", err)
	}
	if got != "/tmp/test-acloud" {
		t.Fatalf("pathToOwnExecutable() = %q, want override value", got)
	}
}

func TestRunCapturesOutputAndSucceeds(t *testing.T) {
	runner := fakeRunner(t, "ok")

	result, err := runner.Run(context.Background(), []string{"playroom", "list"}, Options{})
	if err != nil {
		t.Fatalf("Run() error = %v, want nil", err)
	}
	if result.ExitCode != 0 {
		t.Errorf("ExitCode = %d, want 0", result.ExitCode)
	}
	if !strings.Contains(result.Stdout, "resolved playhouse") || !strings.Contains(result.Stdout, "done") {
		t.Errorf("Stdout = %q, want both stdout lines", result.Stdout)
	}
	if !strings.Contains(result.Stderr, "a warning") {
		t.Errorf("Stderr = %q, want the warning", result.Stderr)
	}
}

// Quick reads must not be line-split and rejoined, or a JSON body could come
// back subtly altered before it reaches the decoder.
func TestRunWithoutOpIDKeepsStdoutByteExact(t *testing.T) {
	runner := fakeRunner(t, "json")

	result, err := runner.Run(context.Background(), []string{"playroom", "list", "-o", "json"}, Options{})
	if err != nil {
		t.Fatalf("Run() error = %v, want nil", err)
	}
	if want := `[{"Name":"demo"}]`; result.Stdout != want {
		t.Errorf("Stdout = %q, want %q", result.Stdout, want)
	}
}

func TestRunStreamsEachLineWhenOpIDSet(t *testing.T) {
	events := &eventRecorder{}
	runner := fakeRunner(t, "ok", WithEmitter(events.emit))

	if _, err := runner.Run(context.Background(), []string{"playroom", "create", "demo"}, Options{OperationID: "op-1"}); err != nil {
		t.Fatalf("Run() error = %v, want nil", err)
	}

	var started, done int
	lines := map[Stream][]string{}
	for _, event := range events.snapshot() {
		if event.OperationID != "op-1" {
			t.Errorf("event %v carries OperationID %q, want op-1", event.Type, event.OperationID)
		}
		switch event.Type {
		case EventStarted:
			started++
			if got := strings.Join(event.Command, " "); got != "acloud playroom create demo" {
				t.Errorf("started Command = %q, want the full command line", got)
			}
		case EventOutput:
			lines[event.Stream] = append(lines[event.Stream], event.Line)
		case EventDone:
			done++
			if event.ExitCode != 0 {
				t.Errorf("done ExitCode = %d, want 0", event.ExitCode)
			}
		}
	}

	if started != 1 || done != 1 {
		t.Errorf("started = %d, done = %d, want exactly one of each", started, done)
	}
	if got := lines[StreamStdout]; len(got) != 2 || got[0] != "resolved playhouse" || got[1] != "done" {
		t.Errorf("stdout lines = %q, want the two stdout lines in order", got)
	}
	if got := lines[StreamStderr]; len(got) != 1 || got[0] != "a warning" {
		t.Errorf("stderr lines = %q, want the single warning", got)
	}
}

// Without an OperationID there is no console pane listening, so emitting would be
// pointless work — and would let a quick poll spam the UI.
func TestRunWithoutOpIDEmitsNothing(t *testing.T) {
	events := &eventRecorder{}
	runner := fakeRunner(t, "ok", WithEmitter(events.emit))

	if _, err := runner.Run(context.Background(), []string{"playroom", "list"}, Options{}); err != nil {
		t.Fatalf("Run() error = %v, want nil", err)
	}
	if got := events.snapshot(); len(got) != 0 {
		t.Errorf("emitted %d events, want none", len(got))
	}
}

func TestRunReturnsExitErrorCarryingStderr(t *testing.T) {
	runner := fakeRunner(t, "fail")

	result, err := runner.Run(context.Background(), []string{"playroom", "create", "demo"}, Options{})
	if err == nil {
		t.Fatal("Run() error = nil, want an ExitError")
	}

	var exitErr *ExitError
	if !errors.As(err, &exitErr) {
		t.Fatalf("Run() error = %T, want *ExitError", err)
	}
	if exitErr.ExitCode != 3 || result.ExitCode != 3 {
		t.Errorf("ExitCode = %d (result %d), want 3", exitErr.ExitCode, result.ExitCode)
	}
	// The CLI's own explanation must survive, with cobra's prefix stripped.
	if want := `playhouse "nope" not found`; !strings.Contains(err.Error(), want) {
		t.Errorf("error = %q, want it to contain %q", err.Error(), want)
	}
	if strings.Contains(err.Error(), "Error: ") {
		t.Errorf("error = %q, should not repeat cobra's \"Error: \" prefix", err.Error())
	}
}

// A command can fail without saying anything; the message must still identify
// what ran rather than being empty.
func TestExitErrorFallsBackToTheCommandLine(t *testing.T) {
	runner := fakeRunner(t, "silent-fail")

	_, err := runner.Run(context.Background(), []string{"playroom", "stop", "demo"}, Options{})
	if err == nil {
		t.Fatal("Run() error = nil, want an ExitError")
	}
	if want := "acloud playroom stop demo exited with code 4"; err.Error() != want {
		t.Errorf("error = %q, want %q", err.Error(), want)
	}
}

func TestCancelStopsARunningCommand(t *testing.T) {
	runner := fakeRunner(t, "sleep", WithKillDelay(time.Second))

	errs := make(chan error, 1)
	go func() {
		_, err := runner.Run(context.Background(), []string{"playroom", "create", "demo"}, Options{OperationID: "op-cancel"})
		errs <- err
	}()

	// Wait for the command to actually be in flight before cancelling it.
	if !eventually(t, func() bool { return runner.Cancel("op-cancel") }) {
		t.Fatal("Cancel() never found the in-flight operation")
	}

	select {
	case err := <-errs:
		if !errors.Is(err, context.Canceled) {
			t.Errorf("Run() error = %v, want it to wrap context.Canceled", err)
		}
	case <-time.After(15 * time.Second):
		t.Fatal("cancelled command did not exit")
	}
}

func TestCancelReportsUnknownOperation(t *testing.T) {
	if New().Cancel("never-started") {
		t.Error("Cancel() = true for an unknown operation, want false")
	}
}

// The registry must not leak entries, or a later id could collide with a stale
// cancel function.
func TestFinishedOperationIsNoLongerCancellable(t *testing.T) {
	runner := fakeRunner(t, "ok")

	if _, err := runner.Run(context.Background(), []string{"playroom", "list"}, Options{OperationID: "op-done"}); err != nil {
		t.Fatalf("Run() error = %v, want nil", err)
	}
	if runner.Cancel("op-done") {
		t.Error("Cancel() = true after the command finished, want false")
	}
}

func TestStdinIsForwardedToTheCommand(t *testing.T) {
	runner := fakeRunner(t, "stdin")

	result, err := runner.Run(context.Background(), []string{"playroom", "open", "demo"}, Options{Stdin: "y\n"})
	if err != nil {
		t.Fatalf("Run() error = %v, want nil", err)
	}
	if want := "answered:y"; result.Stdout != want {
		t.Errorf("Stdout = %q, want %q", result.Stdout, want)
	}
}

func TestRunRejectsArgumentsTheGUIMustNeverExecute(t *testing.T) {
	tests := []struct {
		name      string
		arguments []string
		want      string
	}{
		{name: "no command", arguments: nil, want: "no command"},
		{name: "playhouse interface", arguments: []string{"playhouse", "interface"}, want: "second GUI"},
		{name: "playhouse interface via alias", arguments: []string{"ph", "interface"}, want: "second GUI"},
		{name: "playhouse interface with flags", arguments: []string{"house", "interface", "--dev"}, want: "second GUI"},
	}

	for _, testCase := range tests {
		t.Run(testCase.name, func(t *testing.T) {
			// No fake script: the guard must reject before anything is executed.
			runner := New(WithExecutable("/nonexistent/acloud"))
			_, err := runner.Run(context.Background(), testCase.arguments, Options{})
			if err == nil {
				t.Fatalf("Run(%q) error = nil, want a refusal", testCase.arguments)
			}
			if !strings.Contains(err.Error(), testCase.want) {
				t.Errorf("error = %q, want it to mention %q", err.Error(), testCase.want)
			}
		})
	}
}

func TestRunReportsTimingAndExitCode(t *testing.T) {
	for _, script := range []string{"ok", "fail"} {
		t.Run(script, func(t *testing.T) {
			events := &eventRecorder{}
			runner := fakeRunner(t, script, WithEmitter(events.emit))
			before := time.Now()
			_, _ = runner.Run(context.Background(), []string{"playroom", "create", "demo"}, Options{OperationID: "timed"})
			after := time.Now()
			var started, done Event
			for _, event := range events.snapshot() {
				if event.Type == EventStarted {
					started = event
				}
				if event.Type == EventDone {
					done = event
				}
			}
			start, startErr := time.Parse(time.RFC3339Nano, started.StartedAt)
			end, endErr := time.Parse(time.RFC3339Nano, done.EndedAt)
			if startErr != nil || endErr != nil {
				t.Fatalf("invalid times: %v, %v", startErr, endErr)
			}
			if start.Before(before) || end.After(after) || end.Before(start) || done.StartedAt != started.StartedAt {
				t.Fatalf("invalid interval: %+v, %+v", started, done)
			}
			// The duration uses the monotonic clock and the timestamps the wall clock, so they may differ by a millisecond.
			if difference := done.DurationMilliseconds - end.Sub(start).Milliseconds(); difference < -1 || difference > 1 {
				t.Fatalf("duration = %d, want %d (±1)", done.DurationMilliseconds, end.Sub(start).Milliseconds())
			}
			wantExitCode := 0
			if script == "fail" {
				wantExitCode = 3
			}
			if done.ExitCode != wantExitCode {
				t.Fatalf("exit code = %d, want %d", done.ExitCode, wantExitCode)
			}
		})
	}
}

func TestRunnerForwardsEnvironmentAndRedactsEveryOutput(t *testing.T) {
	t.Setenv("UNREQUESTED_DEMO", "app-value")
	recorder := &eventRecorder{}
	runner := fakeRunner(t, "environment", WithEmitter(recorder.emit))
	result, err := runner.Run(context.Background(), []string{"playroom", "create", "demo", "--env", "FORWARDED_DEMO"}, Options{OperationID: "environment", Environment: []string{"FORWARDED_DEMO=private-forwarded-value\nsecond-private-part"}, UnsetEnvironment: []string{"UNREQUESTED_DEMO"}})
	if result.ExitCode != 3 || err == nil {
		t.Fatalf("child did not receive expected environment: %+v %v", result, err)
	}
	if text := fmt.Sprint(result, err, recorder.snapshot()); strings.Contains(text, "private-forwarded-value") || strings.Contains(text, "second-private-part") {
		t.Fatal("forwarded value leaked")
	}
	if os.Getenv("FORWARDED_DEMO") != "" || os.Getenv("UNREQUESTED_DEMO") != "app-value" {
		t.Fatal("parent environment changed")
	}
}

func TestRunReportsCaptureLimits(t *testing.T) {
	for _, operationID := range []string{"", "capture-limit"} {
		for _, script := range []string{"ok", "exact-limit", "large-stdout", "large-stderr"} {
			t.Run(operationID+"/"+script, func(t *testing.T) {
				events := &eventRecorder{}
				runner := fakeRunner(t, script, WithEmitter(events.emit))
				result, err := runner.Run(context.Background(), []string{"version"}, Options{OperationID: operationID})
				if err != nil {
					t.Fatal(err)
				}
				wantStdout := script == "large-stdout"
				wantStderr := script == "large-stderr"
				if result.StdoutTruncated != wantStdout || result.StderrTruncated != wantStderr {
					t.Fatalf("truncated stdout/stderr = %v/%v, want %v/%v", result.StdoutTruncated, result.StderrTruncated, wantStdout, wantStderr)
				}
				if (wantStdout || script == "exact-limit") && len(result.Stdout) != maxCapture {
					t.Errorf("stdout length = %d, want %d", len(result.Stdout), maxCapture)
				}
				if wantStderr && len(result.Stderr) != maxCapture {
					t.Errorf("stderr length = %d, want %d", len(result.Stderr), maxCapture)
				}
				var warnings int
				for _, event := range events.snapshot() {
					if event.Type == EventOutput && strings.Contains(event.Line, "captured output was cut") {
						warnings++
						if wantStdout && event.Stream != StreamStdout || wantStderr && event.Stream != StreamStderr {
							t.Error("warning has the wrong stream")
						}
					}
				}
				wantWarnings := 0
				if operationID != "" && (wantStdout || wantStderr) {
					wantWarnings = 1
				}
				if warnings != wantWarnings {
					t.Errorf("capture warnings = %d, want %d", warnings, wantWarnings)
				}
			})
		}
	}
}

func TestRunSkipsLongLinesAndResumesStreaming(t *testing.T) {
	events := &eventRecorder{}
	runner := fakeRunner(t, "long-line", WithEmitter(events.emit))
	result, err := runner.Run(context.Background(), []string{"version"}, Options{OperationID: "long-line"})
	if err != nil {
		t.Fatal(err)
	}
	want := strings.Repeat("x", maxLine+1) + "\n" + strings.Repeat("y", maxLine+1) + "\nafter long lines\n"
	if result.Stdout != want || result.StdoutTruncated || result.StderrTruncated {
		t.Fatal("long lines should be captured byte-exactly without reaching the capture limit")
	}
	var lines []string
	for _, event := range events.snapshot() {
		if event.Type == EventOutput {
			lines = append(lines, event.Line)
		}
	}
	if len(lines) != 2 || !strings.Contains(lines[0], "long lines were skipped") || lines[1] != "after long lines" {
		t.Fatalf("streamed lines = %q, want one warning and the following normal line", lines)
	}
}

func TestValidateOutputRejectsEitherTruncatedStream(t *testing.T) {
	for _, result := range []Result{{}, {StdoutTruncated: true}, {StderrTruncated: true}, {StdoutTruncated: true, StderrTruncated: true}} {
		err := result.ValidateOutput()
		if result.StdoutTruncated || result.StderrTruncated {
			if err == nil || err.Error() != "acloud printed more than 4 MiB; the output was cut" {
				t.Fatalf("ValidateOutput(%+v) = %v", result, err)
			}
		} else if err != nil {
			t.Fatal(err)
		}
	}
}

func TestConsumeKeepsLineEndingsInCapture(t *testing.T) {
	events := &eventRecorder{}
	runner := New(WithEmitter(events.emit))
	var capture boundedBuffer
	output := "first\r\n\nlast without newline"
	runner.consume(strings.NewReader(output), StreamStderr, "line-endings", func(line string) string { return line }, &capture)
	if capture.String() != output || capture.truncated {
		t.Fatal("capture changed line endings or reported truncation")
	}
	got := events.snapshot()
	want := []string{"first", "", "last without newline"}
	if len(got) != len(want) {
		t.Fatalf("got %d lines, want %d", len(got), len(want))
	}
	for i, line := range want {
		if got[i].Line != line || got[i].Stream != StreamStderr {
			t.Errorf("event %d = %+v, want stderr line %q", i, got[i], line)
		}
	}
}

func TestRunRedactsCommandSpecificOutputBeforeDisplayingIt(t *testing.T) {
	events := &eventRecorder{}
	runner := fakeRunner(t, "fail", WithEmitter(events.emit))
	result, err := runner.Run(context.Background(), []string{"config", "set-credential-store", "system"}, Options{
		OperationID: "credential-move",
		RedactOutput: func(output string) string {
			return strings.ReplaceAll(output, "nope", "<redacted item>")
		},
	})
	if err == nil || !strings.Contains(err.Error(), "<redacted item>") {
		t.Fatalf("error = %v, want the redacted item", err)
	}
	if !strings.Contains(result.Stderr, "<redacted item>") {
		t.Fatalf("stderr = %q, want the redacted item", result.Stderr)
	}
	if output := fmt.Sprint(events.snapshot()); strings.Contains(output, "nope") || !strings.Contains(output, "<redacted item>") {
		t.Fatalf("item was not redacted in activity: %s", output)
	}
}
