package cli

import (
	"bytes"
	"errors"
	"io"
	"strings"
	"sync"
	"time"
)

const (
	// maxCapture bounds how much of a stream we hold in memory.
	maxCapture = 4 << 20 // 4 MiB

	// maxLine bounds a single line emitted to the activity log.
	maxLine = 1 << 20 // 1 MiB

	partialLineDelay = 500 * time.Millisecond
)

// boundedBuffer is a bounded io.Writer. It never returns an error: failing a
// command because of our own buffer limit would be worse than losing trailing
// output.
type boundedBuffer struct {
	mutex     sync.Mutex
	buffer    bytes.Buffer
	truncated bool
}

func (boundedBuffer *boundedBuffer) Write(data []byte) (int, error) {
	boundedBuffer.mutex.Lock()
	defer boundedBuffer.mutex.Unlock()
	switch room := maxCapture - boundedBuffer.buffer.Len(); {
	case room <= 0:
		boundedBuffer.truncated = len(data) > 0 || boundedBuffer.truncated
	case len(data) > room:
		boundedBuffer.buffer.Write(data[:room])
		boundedBuffer.truncated = true
	default:
		boundedBuffer.buffer.Write(data)
	}
	return len(data), nil
}

func (boundedBuffer *boundedBuffer) String() string {
	boundedBuffer.mutex.Lock()
	defer boundedBuffer.mutex.Unlock()
	return boundedBuffer.buffer.String()
}

// ValidateOutput keeps incomplete command output away from JSON decoders.
func (result Result) ValidateOutput() error {
	if result.StdoutTruncated || result.StderrTruncated {
		return errors.New("acloud printed more than 4 MiB; the output was cut")
	}
	return nil
}

// consume keeps captures byte-exact and redacts streamed lines.
func (runner *Runner) consume(reader io.Reader, stream Stream, operationID string, secrets []string, redactOutput func(string) string, sink *boundedBuffer) {
	if operationID == "" {
		_, _ = io.Copy(sink, reader)
		return
	}

	output := lineOutput{
		secrets:      secrets,
		redactOutput: redactOutput,
		emit: func(line string, partial bool) {
			runner.emit(Event{Type: EventOutput, OperationID: operationID, Stream: stream, Line: line, Partial: partial})
		},
	}
	_, _ = io.Copy(&output, io.TeeReader(reader, sink))
	output.finish()
	if sink.truncated {
		output.emit("acloud printed more than 4 MiB; the captured output was cut", false)
	}
}

type lineOutput struct {
	mutex          sync.Mutex
	line           []byte
	secrets        []string
	redactOutput   func(string) string
	emit           func(line string, partial bool)
	lastWrite      time.Time
	partialTimer   *time.Timer
	partialVisible bool
	skippingLine   bool
	warnedLongLine bool
}

func (output *lineOutput) Write(data []byte) (int, error) {
	output.mutex.Lock()
	defer output.mutex.Unlock()

	written := len(data)
	for len(data) > 0 {
		newline := bytes.IndexByte(data, '\n')
		if newline < 0 {
			output.bufferFragment(data)
			break
		}
		output.bufferFragment(data[:newline+1])
		if !output.skippingLine {
			line := string(bytes.TrimSuffix(output.line[:len(output.line)-1], []byte{'\r'}))
			output.emit(output.redact(line), false)
		}
		output.line = output.line[:0]
		output.skippingLine = false
		output.partialVisible = false
		data = data[newline+1:]
	}
	if len(output.line) > 0 {
		output.lastWrite = time.Now()
		if output.partialTimer == nil {
			output.partialTimer = time.AfterFunc(partialLineDelay, output.emitPartialLine)
		}
	}
	return written, nil
}

func (output *lineOutput) bufferFragment(fragment []byte) {
	if output.skippingLine {
		return
	}
	if len(output.line)+len(fragment) < maxLine {
		output.line = append(output.line, fragment...)
		return
	}
	output.skippingLine = true
	output.line = nil
	if !output.warnedLongLine || output.partialVisible {
		output.emit("acloud reached the 1 MiB line limit; long lines were skipped in live output", false)
		output.warnedLongLine = true
	}
}

func (output *lineOutput) emitPartialLine() {
	output.mutex.Lock()
	defer output.mutex.Unlock()

	if len(output.line) == 0 {
		output.partialTimer = nil
		return
	}
	if remaining := partialLineDelay - time.Since(output.lastWrite); remaining > 0 {
		output.partialTimer.Reset(remaining)
		return
	}
	output.partialTimer = nil
	output.emit(output.redactedUnterminatedLine(), true)
	output.partialVisible = true
}

func (output *lineOutput) finish() {
	output.mutex.Lock()
	defer output.mutex.Unlock()

	if output.partialTimer != nil {
		output.partialTimer.Stop()
		output.partialTimer = nil
	}
	if len(output.line) > 0 {
		output.emit(output.redactedUnterminatedLine(), false)
		output.line = nil
	}
}

// An unfinished line may end inside a credential that ordinary redaction cannot match yet.
func (output *lineOutput) redactedUnterminatedLine() string {
	line := output.redact(string(bytes.TrimSuffix(output.line, []byte{'\r'})))
	maskedFrom := len(line)
	for _, secret := range output.secrets {
		for start := max(0, len(line)-len(secret)+1); start < maskedFrom; start++ {
			if strings.HasPrefix(secret, line[start:]) {
				maskedFrom = start
				break
			}
		}
	}
	if maskedFrom < len(line) {
		return line[:maskedFrom] + redactedValue
	}
	return line
}

// redact blanks the command's secrets, then anything the command asked to hide.
func (output *lineOutput) redact(line string) string {
	line = redactWith(line, output.secrets)
	if output.redactOutput != nil {
		line = output.redactOutput(line)
	}
	return line
}
