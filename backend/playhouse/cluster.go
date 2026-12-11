package playhouse

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strings"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
)

type ClusterReadInput struct {
	Identity string
}

type ClusterDetails struct {
	Identity                     string                      `json:"identity"`
	Status                       string                      `json:"status"`
	DesiredStatus                string                      `json:"desiredStatus"`
	ProvisionStatus              ClusterProvisionStatus      `json:"provisionStatus"`
	Type                         ClusterType                 `json:"type"`
	Version                      string                      `json:"version"`
	UpdateChannel                *ClusterUpdateChannel       `json:"updateChannel"`
	AutoUpgrade                  *bool                       `json:"autoUpgrade"`
	Region                       string                      `json:"region"`
	CloudProvider                string                      `json:"cloudProvider"`
	CloudAccount                 *ClusterCloudAccount        `json:"cloudAccount"`
	CPU                          *int                        `json:"cpu"`
	Memory                       *int                        `json:"memory"`
	EnableMultiAvailabilityZones *bool                       `json:"enableMultiAvailabilityZones"`
	HighlyAvailable              *bool                       `json:"highlyAvailable"`
	EnableNATGateway             *bool                       `json:"enableNATGateway"`
	PodSecurityStandardsProfile  PodSecurityStandardsProfile `json:"podSecurityStandardsProfile"`
	EnableNetworkEncryption      *bool                       `json:"enableNetworkEncryption"`
	NodePortAccess               NodePortAccess              `json:"nodePortAccess"`
	Monitoring                   *bool                       `json:"monitoring"`
	Logging                      *bool                       `json:"logging"`
	DeleteProtection             *bool                       `json:"deleteProtection"`
}

type ClusterProvisionStatus string

const (
	ClusterProvisionUnknown                     ClusterProvisionStatus = "UNKNOWN"
	ClusterProvisionAccepted                    ClusterProvisionStatus = "ACCEPTED"
	ClusterProvisionOIDCProvisioned             ClusterProvisionStatus = "OIDC_PROVISIONED"
	ClusterProvisionClusterProvisioned          ClusterProvisionStatus = "CLUSTER_PROVISIONED"
	ClusterProvisionInitialNodePoolsProvisioned ClusterProvisionStatus = "INITIAL_NODE_POOLS_PROVISIONED"
	ClusterProvisionInitialAddonsProvisioned    ClusterProvisionStatus = "INITIAL_ADDONS_PROVISIONED"
	ClusterProvisionUpdateAccepted              ClusterProvisionStatus = "UPDATE_ACCEPTED"
	ClusterProvisionUpdatePushed                ClusterProvisionStatus = "UPDATE_PUSHED"
	ClusterProvisionDone                        ClusterProvisionStatus = "DONE"
)

type ClusterCloudAccount struct {
	Identity    string `json:"identity"`
	DisplayName string `json:"displayName"`
}

type ClusterUpdateChannel struct {
	Name                     string `json:"name"`
	Available                *bool  `json:"available"`
	KubernetesClusterVersion string `json:"kubernetesClusterVersion"`
}

type ClusterType string

const (
	ClusterTypeProduction  ClusterType = "production"
	ClusterTypeStaging     ClusterType = "staging"
	ClusterTypeTest        ClusterType = "test"
	ClusterTypeDevelopment ClusterType = "development"
	ClusterTypeDemo        ClusterType = "demo"
	ClusterTypeOther       ClusterType = "other"
)

type NodePortAccess string

const (
	NodePortAccessInternal  NodePortAccess = "internal"
	NodePortAccessAllowlist NodePortAccess = "allowlist"
	NodePortAccessPublic    NodePortAccess = "public"
)

type PodSecurityStandardsProfile string

const (
	PodSecurityStandardsPrivileged PodSecurityStandardsProfile = "privileged"
	PodSecurityStandardsBaseline   PodSecurityStandardsProfile = "baseline"
	PodSecurityStandardsRestricted PodSecurityStandardsProfile = "restricted"
)

var clusterIdentityPattern = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

func (input ClusterReadInput) validate() error {
	if !clusterIdentityPattern.MatchString(input.Identity) {
		return errors.New("a playhouse cluster identity is required")
	}
	return nil
}

func GetCluster(ctx context.Context, input ClusterReadInput) (ClusterDetails, error) {
	if err := input.validate(); err != nil {
		return ClusterDetails{}, err
	}
	result, err := cli.Run(ctx, buildGetClusterArguments(input), cli.Options{})
	if err != nil {
		return ClusterDetails{}, err
	}
	if err := result.ValidateOutput(); err != nil {
		return ClusterDetails{}, err
	}
	return decodeCluster(result.Stdout, input.Identity)
}

func buildGetClusterArguments(input ClusterReadInput) []string {
	return cli.NewCommandArguments("clusters", "get").Positional(input.Identity).Add("-o", "json").Build()
}

func decodeCluster(output, identity string) (ClusterDetails, error) {
	var clusters []ClusterDetails
	if err := json.Unmarshal([]byte(output), &clusters); err != nil {
		header, _, _ := strings.Cut(strings.TrimSpace(output), "\n")
		if strings.Join(strings.Fields(header), " ") == "ID CLUSTER STATUS ORGANISATION ENVIRONMENT CONTEXT CLOUD ACCOUNT REGION VERSION" {
			return ClusterDetails{}, errors.New("cluster details require acloud 0.41 or later")
		}
		return ClusterDetails{}, fmt.Errorf("parse cluster details: %w", err)
	}
	if len(clusters) != 1 || clusters[0].Identity != identity {
		return ClusterDetails{}, errors.New("acloud did not return the requested playhouse cluster")
	}
	return clusters[0], nil
}
