package playhouse

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
)

type NodePoolDetails struct {
	Identity              string                        `json:"identity"`
	Name                  string                        `json:"name"`
	ClusterIdentity       string                        `json:"clusterIdentity"`
	NodeSize              string                        `json:"nodeSize"`
	Labels                map[string]string             `json:"labels"`
	AutoScaling           *bool                         `json:"autoScaling"`
	MinSize               *int                          `json:"minSize"`
	MaxSize               *int                          `json:"maxSize"`
	AvailabilityZone      string                        `json:"availabilityZone"`
	UpgradeStrategy       NodePoolUpgradeStrategy       `json:"upgradeStrategy"`
	SecurityUpdatesOnJoin NodePoolSecurityUpdatesOnJoin `json:"securityUpdatesOnJoin"`
	VolumeSize            *int                          `json:"volumeSize"`
}

type NodePoolUpgradeStrategy string

const (
	NodePoolUpgradeReplace                         NodePoolUpgradeStrategy = "REPLACE"
	NodePoolUpgradeInPlace                         NodePoolUpgradeStrategy = "INPLACE"
	NodePoolUpgradeInPlaceWithoutDrain             NodePoolUpgradeStrategy = "INPLACE_WITHOUT_DRAIN"
	NodePoolUpgradeReplaceMinorInPlacePatch        NodePoolUpgradeStrategy = "REPLACE_MINOR_INPLACE_PATCH"
	NodePoolUpgradeReplaceMinorInPlacePatchNoDrain NodePoolUpgradeStrategy = "REPLACE_MINOR_INPLACE_PATCH_WITHOUT_DRAIN"
)

type NodePoolSecurityUpdatesOnJoin string

const (
	NodePoolSecurityUpdatesOff              NodePoolSecurityUpdatesOnJoin = "OFF"
	NodePoolSecurityUpdatesInstall          NodePoolSecurityUpdatesOnJoin = "INSTALL"
	NodePoolSecurityUpdatesInstallAndReboot NodePoolSecurityUpdatesOnJoin = "INSTALL_AND_REBOOT"
	NodePoolSecurityUpdatesUpgrade          NodePoolSecurityUpdatesOnJoin = "UPGRADE"
	NodePoolSecurityUpdatesUpgradeAndReboot NodePoolSecurityUpdatesOnJoin = "UPGRADE_AND_REBOOT"
)

func ListNodePools(ctx context.Context, input ClusterReadInput) ([]NodePoolDetails, error) {
	if err := input.validate(); err != nil {
		return nil, err
	}
	result, err := cli.Run(ctx, buildListNodePoolsArguments(input), cli.Options{})
	if err != nil {
		return nil, explainNodePoolReadError(err)
	}
	if err := result.ValidateOutput(); err != nil {
		return nil, err
	}
	return decodeNodePools(result.Stdout, input.Identity)
}

func buildListNodePoolsArguments(input ClusterReadInput) []string {
	return cli.NewCommandArguments("node-pools", "get").Str("--cluster", input.Identity).Add("-o", "json").Build()
}

func explainNodePoolReadError(err error) error {
	var exitError *cli.ExitError
	if errors.As(err, &exitError) && strings.Contains(exitError.Stderr, "unknown shorthand flag: 'o'") {
		return errors.New("node pool details require acloud 0.41 or later")
	}
	return err
}

func decodeNodePools(output, identity string) ([]NodePoolDetails, error) {
	var pools []NodePoolDetails
	if err := json.Unmarshal([]byte(output), &pools); err != nil {
		return nil, fmt.Errorf("parse node pool details: %w", err)
	}
	if pools == nil {
		return nil, errors.New("acloud did not report node pools")
	}
	for _, pool := range pools {
		if pool.ClusterIdentity != identity {
			return nil, errors.New("acloud returned a node pool for a different cluster")
		}
	}
	return pools, nil
}
