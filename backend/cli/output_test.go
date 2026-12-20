package cli

import (
	"io"
	"strings"
	"testing"
	"time"
)

func TestConsumeStreamsUnfinishedLineUntilItCompletes(t *testing.T) {
	t.Parallel()

	writer, events, captured := consumeTestPipe(t, nil)
	writeTestOutput(t, writer, "Waiting for the HTTP proxy")
	checkOutputEvent(t, events, "Waiting for the HTTP proxy", true)
	writeTestOutput(t, writer, ".")
	checkOutputEvent(t, events, "Waiting for the HTTP proxy.", true)
	writeTestOutput(t, writer, "..\r\nready\n")
	checkOutputEvent(t, events, "Waiting for the HTTP proxy...", false)
	checkOutputEvent(t, events, "ready", false)
	writer.Close()

	if got := <-captured; got != "Waiting for the HTTP proxy...\r\nready\n" {
		t.Errorf("captured output = %q", got)
	}
	if extra, ok := <-events; ok {
		t.Errorf("extra output event: %+v", extra)
	}
}

func TestConsumeRedactsPartialCredentials(t *testing.T) {
	t.Parallel()

	writer, events, captured := consumeTestPipe(t, []string{"complete-secret", "split-secret"})
	writeTestOutput(t, writer, "Credentials: complete-secret and split-se")
	checkOutputEvent(t, events, "Credentials: <redacted> and <redacted>", true)
	writeTestOutput(t, writer, "cret\n")
	checkOutputEvent(t, events, "Credentials: <redacted> and <redacted>", false)
	writeTestOutput(t, writer, "split-se")
	writer.Close()
	checkOutputEvent(t, events, "<redacted>", false)

	if got := <-captured; got != "Credentials: complete-secret and split-secret\nsplit-se" {
		t.Errorf("capture did not preserve the raw text: %q", got)
	}
}

func TestConsumeReplacesPartialLineWhenItExceedsTheLimit(t *testing.T) {
	t.Parallel()

	writer, events, captured := consumeTestPipe(t, nil)
	writeTestOutput(t, writer, "Starting")
	checkOutputEvent(t, events, "Starting", true)
	writeTestOutput(t, writer, strings.Repeat(".", maxLine)+"\nready\n")
	checkOutputEvent(t, events, "acloud reached the 1 MiB line limit; long lines were skipped in live output", false)
	checkOutputEvent(t, events, "ready", false)
	writer.Close()
	<-captured
}

func consumeTestPipe(t *testing.T, secrets []string) (*io.PipeWriter, <-chan Event, <-chan string) {
	t.Helper()
	reader, writer := io.Pipe()
	t.Cleanup(func() {
		writer.Close()
		reader.Close()
	})
	events := make(chan Event, 16)
	captured := make(chan string, 1)
	runner := New(WithEmitter(func(event Event) { events <- event }))
	go func() {
		var output boundedBuffer
		runner.consume(reader, StreamStderr, "test", secrets, nil, &output)
		close(events)
		captured <- output.String()
	}()
	return writer, events, captured
}

func writeTestOutput(t *testing.T, writer io.Writer, text string) {
	t.Helper()
	if _, err := io.WriteString(writer, text); err != nil {
		t.Fatal(err)
	}
}

func checkOutputEvent(t *testing.T, events <-chan Event, line string, partial bool) {
	t.Helper()
	select {
	case event := <-events:
		if event.Type != EventOutput || event.OperationID != "test" ||
			event.Stream != StreamStderr || event.Line != line || event.Partial != partial {
			t.Fatalf("output event = %+v, want stderr line %q with partial=%v", event, line, partial)
		}
	case <-time.After(4 * time.Second):
		t.Fatalf("timed out waiting for %q with partial=%v", line, partial)
	}
}
