package playhouse

import (
	"strings"
	"testing"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
)

func TestDecodeNodePoolDetails(t *testing.T) {
	output := `[{
		"identity":"pool1","name":"playrooms","clusterIdentity":"` + testClusterIdentity + `",
		"labels":{"playroom":"true"},
		"autoScaling":true,"minSize":0,"maxSize":4,"nodeSize":"cpx31","availabilityZone":"fsn1-dc14",
		"upgradeStrategy":"REPLACE","securityUpdatesOnJoin":"INSTALL_AND_REBOOT","volumeSize":null
	},{
		"identity":"pool2","name":"system","clusterIdentity":"` + testClusterIdentity + `",
		"autoScaling":false,"minSize":1,"maxSize":1,"volumeSize":50
	}]`
	pools, err := decodeNodePools(cli.Result{Stdout: output}, testClusterIdentity)
	if err != nil || len(pools) != 2 {
		t.Fatalf("decode node pools: %+v, %v", pools, err)
	}
	first, second := pools[0], pools[1]
	if first.Identity != "pool1" || first.Name != "playrooms" || first.NodeSize != "cpx31" ||
		first.Labels["playroom"] != "true" || second.Labels != nil ||
		first.AvailabilityZone != "fsn1-dc14" || first.UpgradeStrategy != NodePoolUpgradeReplace ||
		first.SecurityUpdatesOnJoin != NodePoolSecurityUpdatesInstallAndReboot ||
		first.AutoScaling == nil || !*first.AutoScaling || first.MinSize == nil || *first.MinSize != 0 ||
		first.MaxSize == nil || *first.MaxSize != 4 || first.VolumeSize != nil {
		t.Fatalf("unexpected autoscaling pool: %+v", first)
	}
	if second.AutoScaling == nil || *second.AutoScaling || second.VolumeSize == nil || *second.VolumeSize != 50 {
		t.Fatalf("unexpected fixed-size pool: %+v", second)
	}
}

func TestDecodeNodePoolsDistinguishesEmptyAndUnknown(t *testing.T) {
	pools, err := decodeNodePools(cli.Result{Stdout: "[]"}, testClusterIdentity)
	if err != nil || pools == nil || len(pools) != 0 {
		t.Fatalf("expected an empty list: %+v, %v", pools, err)
	}
	for _, output := range []string{"null", "table", `[{"clusterIdentity":"other"}]`} {
		if _, err := decodeNodePools(cli.Result{Stdout: output}, testClusterIdentity); err == nil {
			t.Errorf("accepted invalid node pool output %q", output)
		}
	}
}

func TestNodePoolReadExplainsUnsupportedOutput(t *testing.T) {
	oldAcloud := &cli.ExitError{Stderr: "Error: unknown shorthand flag: 'o' in -o"}
	if err := explainNodePoolReadError(oldAcloud); !strings.Contains(err.Error(), "require acloud 0.41") {
		t.Fatalf("unexpected error: %v", err)
	}
	failedRead := &cli.ExitError{Stderr: "Error: permission denied"}
	if err := explainNodePoolReadError(failedRead); err != failedRead {
		t.Fatalf("lost CLI error: %v", err)
	}
}
