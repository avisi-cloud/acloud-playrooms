package playhouse

import (
	"context"
	"strings"
	"testing"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli/clitest"
)

// oddOutputCase is what a reader does with output that is not the usual JSON.
// wantErr is "" when the reader accepts it and returns wantLen entries.
type oddOutputCase struct {
	name    string
	stdout  string
	wantErr string
	wantLen int
}

func runOddOutputCases(t *testing.T, _ string, read func() (int, error), tests []oddOutputCase) {
	t.Helper()
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			clitest.FakeAcloud(t, test.stdout)
			count, err := read()
			if test.wantErr != "" {
				if err == nil || !strings.Contains(err.Error(), test.wantErr) {
					t.Fatalf("err = %v, want it to contain %q", err, test.wantErr)
				}
				return
			}
			if err != nil || count != test.wantLen {
				t.Fatalf("count = %d, err = %v, want %d entries", count, err, test.wantLen)
			}
		})
	}
}

func listCases(command, unknownField string) []oddOutputCase {
	return []oddOutputCase{
		{"empty", "", "`acloud " + command + "` printed nothing", 0},
		{"not json", "Error: not logged in\n", "\"Error: not logged in\"", 0},
		{"null", "null", "", 0},
		{"empty list", "[]", "", 0},
		{"unknown extra field", unknownField, "", 1},
	}
}

func TestListEnvironmentsHandlesOddOutput(t *testing.T) {
	runOddOutputCases(t, "environments get", func() (int, error) {
		rows, err := ListEnvironments(context.Background())
		return len(rows), err
	}, listCases("environments get", `[{"Slug":"a","futureField":1}]`))
}

func TestListCloudAccountsHandlesOddOutput(t *testing.T) {
	runOddOutputCases(t, "cloud-accounts get", func() (int, error) {
		rows, err := ListCloudAccounts(context.Background())
		return len(rows), err
	}, listCases("cloud-accounts get", `[{"Identity":"a","futureField":1}]`))
}

func TestListClusterVersionsHandlesOddOutput(t *testing.T) {
	runOddOutputCases(t, "cluster-versions get", func() (int, error) {
		rows, err := ListClusterVersions(context.Background())
		return len(rows), err
	}, listCases("cluster-versions get", `[{"version":"v1.34.1","futureField":1}]`))
}

func TestListUpdateChannelsHandlesOddOutput(t *testing.T) {
	runOddOutputCases(t, "update-channels get", func() (int, error) {
		rows, err := ListUpdateChannels(context.Background())
		return len(rows), err
	}, listCases("update-channels get", `[{"name":"regular","futureField":1}]`))
}

func TestListNodePoolsHandlesOddOutput(t *testing.T) {
	input := ClusterReadInput{Identity: testClusterIdentity}
	pool := `[{"identity":"p","clusterIdentity":"` + testClusterIdentity + `","futureField":1}]`
	runOddOutputCases(t, "node-pools get", func() (int, error) {
		rows, err := ListNodePools(context.Background(), input)
		return len(rows), err
	}, []oddOutputCase{
		{"empty", "", "`acloud node-pools get` printed nothing", 0},
		{"not json", "Error: not logged in\n", "\"Error: not logged in\"", 0},
		{"null", "null", "acloud did not report node pools", 0},
		{"empty list", "[]", "", 0},
		{"unknown extra field", pool, "", 1},
	})
}

func TestGetClusterHandlesOddOutput(t *testing.T) {
	input := ClusterReadInput{Identity: testClusterIdentity}
	cluster := `[{"identity":"` + testClusterIdentity + `","futureField":1}]`
	runOddOutputCases(t, "clusters get", func() (int, error) {
		details, err := GetCluster(context.Background(), input)
		if err != nil {
			return 0, err
		}
		return len(details.Identity), nil
	}, []oddOutputCase{
		{"empty", "", "`acloud clusters get` printed nothing", 0},
		{"not json", "Error: not logged in\n", "\"Error: not logged in\"", 0},
		{"null", "null", "did not return the requested playhouse cluster", 0},
		{"empty list", "[]", "did not return the requested playhouse cluster", 0},
		{"unknown extra field", cluster, "", len(testClusterIdentity)},
	})
}
