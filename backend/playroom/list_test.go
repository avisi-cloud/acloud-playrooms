package playroom

import (
	"context"
	"encoding/json"
	"github.com/avisi-cloud/acloud-playrooms/backend/cli/clitest"
	"strings"
	"testing"
)

// Trimmed from `acloud playroom list -o json` (0.39.0): one room with
// forwarded ports, one with SSH only.
const playroomListJSON = `[
  {"name":"web","owner":"someone@example.com","status":"Ready","sshHost":"web","createdAt":"2026-10-23T09:00:00Z","diskSize":"10Gi","diskType":"persistent","system":"read-only","outdated":true,
   "cpuUsed":"120m","memUsed":"1.1Gi","diskUsed":"3.2Gi",
   "capabilityProfile":"minimal","capabilityAdditions":["NET_RAW","SYS_PTRACE"],
   "ports":[{"port":3000,"targetPort":3000},{"port":80,"targetPort":8080}]},
  {"name":"plain","owner":"someone@example.com","status":"Stopped","createdAt":"2026-10-23T09:00:00Z","cpuUsed":"","memUsed":"","ports":null}
]`

func TestListingDecodesTheJSONPlayroomListPrints(t *testing.T) {
	var rows []Listing
	if err := json.Unmarshal([]byte(playroomListJSON), &rows); err != nil {
		t.Fatalf("decode playroom list: %v", err)
	}
	if len(rows) != 2 {
		t.Fatalf("got %d rows, want 2", len(rows))
	}

	want := []PortForward{{Port: 3000, TargetPort: 3000}, {Port: 80, TargetPort: 8080}}
	if len(rows[0].Ports) != len(want) {
		t.Fatalf("got ports %+v, want %+v", rows[0].Ports, want)
	}
	for i := range want {
		if rows[0].Ports[i] != want[i] {
			t.Errorf("port %d: got %+v, want %+v", i, rows[0].Ports[i], want[i])
		}
	}
	if rows[0].Name != "web" || rows[0].DiskSize != "10Gi" {
		t.Errorf("lowercase keys must still fill the fields, got %+v", rows[0])
	}
	if !rows[0].Outdated || rows[1].Outdated {
		t.Errorf("outdated = %v / %v, want true / false", rows[0].Outdated, rows[1].Outdated)
	}
	if rows[0].CapabilityProfile != "minimal" || len(rows[0].CapabilityAdditions) != 2 {
		t.Errorf("capabilities = %q + %v, want minimal + 2 additions", rows[0].CapabilityProfile, rows[0].CapabilityAdditions)
	}
	if rows[1].Ports != nil {
		t.Errorf("SSH-only room: got ports %+v, want none", rows[1].Ports)
	}
	if rows[0].CPUUsed != "120m" || rows[0].MemUsed != "1.1Gi" || rows[0].DiskUsed != "3.2Gi" {
		t.Errorf("got usage %q / %q / %q, want 120m / 1.1Gi / 3.2Gi", rows[0].CPUUsed, rows[0].MemUsed, rows[0].DiskUsed)
	}
	if rows[1].CPUUsed != "" || rows[1].MemUsed != "" || rows[1].DiskUsed != "" {
		t.Errorf("stopped room: got usage %q / %q / %q, want empty", rows[1].CPUUsed, rows[1].MemUsed, rows[1].DiskUsed)
	}
}

func TestListSurvivesOddOutput(t *testing.T) {
	tests := []struct {
		name    string
		stdout  string
		wantErr string
		check   func(t *testing.T, rows []Listing)
	}{
		{name: "empty", stdout: "", wantErr: "`acloud playroom list` printed nothing"},
		{name: "not json", stdout: "Error: not logged in\n", wantErr: `"Error: not logged in"`},
		{name: "object", stdout: `{"rooms":[]}`, wantErr: "`acloud playroom list`"},
		{name: "null", stdout: "null", check: func(t *testing.T, rows []Listing) {
			if len(rows) != 0 {
				t.Errorf("rows = %v", rows)
			}
		}},
		{name: "empty list", stdout: "[]", check: func(t *testing.T, rows []Listing) {
			if len(rows) != 0 {
				t.Errorf("rows = %v", rows)
			}
		}},
		{name: "bad dates leave that room's date unreported", stdout: `[
			{"name":"a","createdAt":"2026-10-23T09:00:00Z"},
			{"name":"b","createdAt":""},
			{"name":"c","createdAt":"yesterday"},
			{"name":"d","createdAt":null},
			{"name":"e"},
			{"name":"f","createdAt":"0001-01-01T00:00:00Z"},
			{"name":"g","createdAt":5}]`, check: func(t *testing.T, rows []Listing) {
			if len(rows) != 7 {
				t.Fatalf("got %d rows, want 7", len(rows))
			}
			if rows[0].CreatedAt == nil || rows[0].CreatedAt.Year() != 2026 {
				t.Errorf("a: CreatedAt = %v", rows[0].CreatedAt)
			}
			for _, row := range rows[1:] {
				if row.CreatedAt != nil {
					t.Errorf("%s: CreatedAt = %v, want unreported", row.Name, row.CreatedAt)
				}
			}
			for i, name := range []string{"a", "b", "c", "d", "e", "f", "g"} {
				if rows[i].Name != name {
					t.Errorf("row %d = %q, want %q", i, rows[i].Name, name)
				}
			}
		}},
		{name: "unknown fields and missing fields stay as they are", stdout: `[{"name":"a","futureField":{"x":1}}]`, check: func(t *testing.T, rows []Listing) {
			if len(rows) != 1 || rows[0].Name != "a" || rows[0].Status != "" || rows[0].CreatedAt != nil {
				t.Errorf("rows = %+v", rows)
			}
		}},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			clitest.FakeAcloud(t, test.stdout)
			rows, err := List(context.Background(), ListInput{})
			if test.wantErr != "" {
				if err == nil || !strings.Contains(err.Error(), test.wantErr) {
					t.Fatalf("err = %v, want it to contain %q", err, test.wantErr)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			test.check(t, rows)
		})
	}
}

func TestListingKeepsAnUnreportedDateAsNull(t *testing.T) {
	data, err := json.Marshal(Listing{Name: "a"})
	if err != nil || !strings.Contains(string(data), `"CreatedAt":null`) {
		t.Fatalf("got %s, %v", data, err)
	}
}
