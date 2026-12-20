package cli

import (
	"bufio"
	"bytes"
	"errors"
	"io"
	"sync"
)

const (
	// maxCapture bounds how much of a stream we hold in memory.
	maxCapture = 4 << 20 // 4 MiB

	// maxLine bounds a single line emitted to the activity log.
	maxLine = 1 << 20 // 1 MiB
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
func (runner *Runner) consume(reader io.Reader, stream Stream, operationID string, redactLine func(string) string, sink *boundedBuffer) {
	if operationID == "" {
		_, _ = io.Copy(sink, reader)
		return
	}

	output := bufio.NewReader(io.TeeReader(reader, sink))
	var line []byte
	var skippingLine, warnedLongLine bool
	for {
		fragment, err := output.ReadSlice('\n')
		if !skippingLine {
			if len(line)+len(fragment) >= maxLine {
				skippingLine = true
				line = nil
				if !warnedLongLine {
					runner.emit(Event{Type: EventOutput, OperationID: operationID, Stream: stream, Line: "acloud reached the 1 MiB line limit; long lines were skipped in live output"})
					warnedLongLine = true
				}
			} else {
				line = append(line, fragment...)
			}
		}
		if err == bufio.ErrBufferFull {
			continue
		}
		if !skippingLine && len(line) > 0 {
			line = bytes.TrimSuffix(line, []byte{'\n'})
			line = bytes.TrimSuffix(line, []byte{'\r'})
			runner.emit(Event{Type: EventOutput, OperationID: operationID, Stream: stream, Line: redactLine(string(line))})
		}
		line = line[:0]
		skippingLine = false
		if err != nil {
			break
		}
	}
	if sink.truncated {
		runner.emit(Event{Type: EventOutput, OperationID: operationID, Stream: stream, Line: "acloud printed more than 4 MiB; the captured output was cut"})
	}
}
