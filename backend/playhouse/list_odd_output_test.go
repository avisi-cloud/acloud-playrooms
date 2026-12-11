package playhouse

import (
	"context"
	"strings"
	"testing"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli/clitest"
)

func TestPlayhouseReaderHandlesOddOutput(t *testing.T) {
	tests := []struct {
		name    string
		stdout  string
		wantErr string
		wantLen int
	}{
		{"empty", "", "`acloud playhouse list` printed nothing", 0},
		{"not json", "Error: not logged in\n", "\"Error: not logged in\"", 0},
		{"null", "null", "", 0},
		{"empty list", "[]", "", 0},
		{"unknown extra field", `[{"identity":"a1","futureField":1}]`, "", 1},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			clitest.FakeAcloud(t, test.stdout)
			rows, err := List(context.Background())
			if test.wantErr != "" {
				if err == nil || !strings.Contains(err.Error(), test.wantErr) {
					t.Fatalf("err = %v, want it to contain %q", err, test.wantErr)
				}
				return
			}
			if err != nil || len(rows) != test.wantLen {
				t.Fatalf("rows = %v, err = %v, want %d rows", rows, err, test.wantLen)
			}
		})
	}
}
