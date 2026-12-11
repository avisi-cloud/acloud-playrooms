package playhouse

import (
	"strings"
	"testing"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
)

const testClusterIdentity = "1a24bd4e-4b54-4fec-807e-512cf1f36762"

func TestDecodeClusterDetails(t *testing.T) {
	output := `[{
		"identity":"` + testClusterIdentity + `","type":"development","version":"v1.34.1",
		"status":"running","desiredStatus":"stopping","provisionStatus":"DONE",
		"updateChannel":{"name":"stable","available":false,"kubernetesClusterVersion":"v1.34.1"},
		"autoUpgrade":false,"region":"eu-west-1","cloudProvider":"aws",
		"cloudAccount":{"identity":"a1","displayName":"Platform AWS"},
		"cpu":null,"memory":8192,"enableMultiAvailabilityZones":true,"highlyAvailable":true,
		"enableNATGateway":true,"podSecurityStandardsProfile":"baseline",
		"enableNetworkEncryption":true,"nodePortAccess":"allowlist","monitoring":true,
		"logging":false,"deleteProtection":true
	}]`
	cluster, err := decodeCluster(cli.Result{Stdout: output}, testClusterIdentity)
	if err != nil {
		t.Fatal(err)
	}
	if cluster.Type != ClusterTypeDevelopment || cluster.Version != "v1.34.1" ||
		cluster.Status != "running" || cluster.DesiredStatus != "stopping" || cluster.ProvisionStatus != ClusterProvisionDone ||
		cluster.Region != "eu-west-1" || cluster.CloudProvider != "aws" ||
		cluster.CloudAccount == nil || cluster.CloudAccount.DisplayName != "Platform AWS" ||
		cluster.UpdateChannel == nil || cluster.UpdateChannel.Name != "stable" ||
		cluster.CPU != nil || cluster.Memory == nil || *cluster.Memory != 8192 ||
		cluster.PodSecurityStandardsProfile != PodSecurityStandardsBaseline || cluster.NodePortAccess != NodePortAccessAllowlist {
		t.Fatalf("unexpected cluster details: %+v", cluster)
	}
	for _, field := range []*bool{
		cluster.EnableMultiAvailabilityZones, cluster.HighlyAvailable, cluster.EnableNATGateway,
		cluster.EnableNetworkEncryption, cluster.Monitoring, cluster.DeleteProtection,
	} {
		if field == nil || !*field {
			t.Fatalf("expected the reported setting to be on: %+v", cluster)
		}
	}
	for _, field := range []*bool{cluster.AutoUpgrade, cluster.Logging, cluster.UpdateChannel.Available} {
		if field == nil || *field {
			t.Fatalf("expected the reported setting to be off: %+v", cluster)
		}
	}
}

func TestDecodeClusterWithMissingFields(t *testing.T) {
	cluster, err := decodeCluster(cli.Result{Stdout: `[{"identity":"` + testClusterIdentity + `","cpu":0,"memory":null}]`}, testClusterIdentity)
	if err != nil {
		t.Fatal(err)
	}
	if cluster.Type != "" || cluster.AutoUpgrade != nil || cluster.CloudAccount != nil ||
		cluster.Status != "" || cluster.DesiredStatus != "" || cluster.ProvisionStatus != "" ||
		cluster.UpdateChannel != nil || cluster.Memory != nil || cluster.CPU == nil || *cluster.CPU != 0 {
		t.Fatalf("missing fields did not stay unknown: %+v", cluster)
	}
}

func TestDecodeClusterWithUnknownStatus(t *testing.T) {
	cluster, err := decodeCluster(cli.Result{Stdout: `[{"identity":"` + testClusterIdentity + `","status":"future-status","desiredStatus":"future-target","provisionStatus":"FUTURE_PHASE"}]`}, testClusterIdentity)
	if err != nil {
		t.Fatal(err)
	}
	if cluster.Status != "future-status" || cluster.DesiredStatus != "future-target" || cluster.ProvisionStatus != "FUTURE_PHASE" {
		t.Fatalf("unexpected cluster status: %+v", cluster)
	}
}

func TestDecodeClusterReadFailures(t *testing.T) {
	for _, test := range []struct {
		output string
		want   string
	}{
		{"ID    CLUSTER    STATUS    ORGANISATION    ENVIRONMENT    CONTEXT    CLOUD ACCOUNT    REGION    VERSION\nrow", "require acloud 0.41"},
		{"unexpected output", "printed output this app cannot read"},
		{"[]", "did not return the requested playhouse"},
		{`[{"identity":"other"}]`, "did not return the requested playhouse"},
	} {
		_, err := decodeCluster(cli.Result{Stdout: test.output}, testClusterIdentity)
		if err == nil || !strings.Contains(err.Error(), test.want) {
			t.Errorf("decodeCluster(%q) error = %v, want %q", test.output, err, test.want)
		}
	}
}
