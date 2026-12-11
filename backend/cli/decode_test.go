package cli

import (
	"strings"
	"testing"
)

func TestDecodeJSONNamesTheCommandAndQuotesTheFirstLine(t *testing.T) {
	tests := []struct {
		name   string
		result Result
		want   []string
	}{
		{"empty", Result{}, []string{"`acloud playroom list` printed nothing"}},
		{"blank with stderr", Result{Stdout: " \n", Stderr: "\nwarning: no token\nmore"}, []string{"printed nothing", `"warning: no token"`}},
		{"not json", Result{Stdout: "Error: not logged in\nsecond"}, []string{"`acloud playroom list`", `"Error: not logged in"`}},
		{"wrong shape", Result{Stdout: `{"a":1}`}, []string{"`acloud playroom list`", `{\"a\":1}`}},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			var rows []string
			err := test.result.DecodeJSON("playroom list", &rows)
			if err == nil {
				t.Fatal("want an error")
			}
			for _, want := range test.want {
				if !strings.Contains(err.Error(), want) {
					t.Errorf("error %q lacks %q", err, want)
				}
			}
			if strings.Contains(err.Error(), "second") {
				t.Errorf("error %q quotes more than the first line", err)
			}
		})
	}
}

func TestDecodeJSONCutsALongFirstLine(t *testing.T) {
	var rows []string
	err := Result{Stdout: strings.Repeat("é", 500)}.DecodeJSON("x", &rows)
	if err == nil || len(err.Error()) > 600 {
		t.Fatalf("got %v, want a bounded error", err)
	}
}

func TestDecodeJSONAcceptsNullAndEmptyLists(t *testing.T) {
	for _, stdout := range []string{"null", "[]", " [] \n"} {
		var rows []string
		if err := (Result{Stdout: stdout}).DecodeJSON("x", &rows); err != nil || len(rows) != 0 {
			t.Errorf("%q: rows %v, err %v", stdout, rows, err)
		}
	}
}
