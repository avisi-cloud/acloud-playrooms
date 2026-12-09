import type { ClusterDetails } from '../../core/services/wails-api';

export type PlayhouseUpgrade =
  | { state: 'available'; version: string; installsAutomatically: boolean }
  | { state: 'up-to-date' }
  | { state: 'unknown' };

const VERSION_PATTERN = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

interface ParsedVersion {
  numbers: [number, number, number];
  preRelease: string[];
}

function parseVersion(version: string): ParsedVersion | null {
  const match = VERSION_PATTERN.exec(version.trim());
  if (!match) return null;
  return {
    numbers: [Number(match[1]), Number(match[2]), Number(match[3])],
    preRelease: match[4] ? match[4].split('.') : [],
  };
}

function comparePreReleaseIdentifier(left: string, right: string): number {
  const leftIsNumber = /^\d+$/.test(left);
  const rightIsNumber = /^\d+$/.test(right);
  if (leftIsNumber && rightIsNumber) return Math.sign(Number(left) - Number(right));
  if (leftIsNumber) return -1;
  if (rightIsNumber) return 1;
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Semantic version order, the same rule acloud's own upgrade check uses; null when either side is not a version. */
export function compareClusterVersions(left: string, right: string): number | null {
  const parsedLeft = parseVersion(left);
  const parsedRight = parseVersion(right);
  if (!parsedLeft || !parsedRight) return null;
  for (let index = 0; index < 3; index++) {
    const difference = parsedLeft.numbers[index] - parsedRight.numbers[index];
    if (difference !== 0) return Math.sign(difference);
  }
  const leftParts = parsedLeft.preRelease;
  const rightParts = parsedRight.preRelease;
  if (leftParts.length === 0 || rightParts.length === 0) {
    return Math.sign(rightParts.length - leftParts.length);
  }
  for (let index = 0; index < Math.min(leftParts.length, rightParts.length); index++) {
    const difference = comparePreReleaseIdentifier(leftParts[index], rightParts[index]);
    if (difference !== 0) return difference;
  }
  return Math.sign(leftParts.length - rightParts.length);
}

/**
 * Compares the cluster with the version its update channel points to. An upgrade
 * counts as available only when the channel is available, the channel version is
 * newer and acloud lists it as a cluster version; anything else stays unknown.
 */
export function describePlayhouseUpgrade(
  cluster: Pick<ClusterDetails, 'version' | 'updateChannel' | 'autoUpgrade'> | null,
  clusterVersions: readonly string[] | null,
): PlayhouseUpgrade {
  const channel = cluster?.updateChannel;
  if (!cluster || !cluster.version || !channel?.kubernetesClusterVersion) {
    return { state: 'unknown' };
  }
  const order = compareClusterVersions(channel.kubernetesClusterVersion, cluster.version);
  if (order === null) return { state: 'unknown' };
  if (order === 0) return { state: 'up-to-date' };
  const installable = channel.available === true && clusterVersions !== null;
  if (order < 0 || !installable || !clusterVersions.includes(channel.kubernetesClusterVersion)) {
    return { state: 'unknown' };
  }
  return {
    state: 'available',
    version: channel.kubernetesClusterVersion,
    installsAutomatically: cluster.autoUpgrade === true,
  };
}
