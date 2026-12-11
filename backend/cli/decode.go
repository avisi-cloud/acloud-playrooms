package cli

import (
	"encoding/json"
	"fmt"
	"strings"
	"unicode/utf8"
)

// maxFirstLine bounds how much of a bad output is quoted in an error.
const maxFirstLine = 200

// DecodeJSON decodes what `acloud <command>` printed. When that is not the JSON
// the reader expects, the error names the command and quotes the first line, so
// "unexpected end of JSON input" never reaches the user on its own.
func (result Result) DecodeJSON(command string, target any) error {
	output := strings.TrimSpace(result.Stdout)
	if output == "" {
		return fmt.Errorf("`acloud %s` printed nothing%s", command, result.stderrHint())
	}
	if err := json.Unmarshal([]byte(output), target); err != nil {
		return fmt.Errorf("`acloud %s` printed output this app cannot read (%v); it starts with %q", command, err, quotedLine(output))
	}
	return nil
}

func (result Result) stderrHint() string {
	if line := quotedLine(result.Stderr); line != "" {
		return "; it said " + fmt.Sprintf("%q", line)
	}
	return ""
}

// quotedLine returns the first non-empty line, cut to a readable length.
func quotedLine(text string) string {
	for _, line := range strings.Split(text, "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		if len(line) > maxFirstLine {
			cut := maxFirstLine
			for cut > 0 && !utf8.RuneStart(line[cut]) {
				cut--
			}
			return line[:cut] + "…"
		}
		return line
	}
	return ""
}
