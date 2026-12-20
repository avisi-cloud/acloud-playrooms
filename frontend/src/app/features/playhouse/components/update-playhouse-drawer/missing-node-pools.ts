import type { NodePoolDetails } from '../../../../core/services/wails-api';

/** The node pools a playhouse needs; `playhouse update` adds any that is missing. */
export type PlayhouseNodePoolKind = 'system' | 'playrooms' | 'privileged';

const SYSTEM_POOL_NAME = 'system';
const PLAYROOMS_POOL_LABEL = 'playroom';
const PRIVILEGED_POOL_LABEL = 'playroom-privileged';

/** Same detection as acloud: the playroom pools by label, so a pool scaled to zero still counts. */
export function missingNodePools(pools: NodePoolDetails[]): PlayhouseNodePoolKind[] {
  const hasLabel = (label: string) => pools.some((pool) => pool.labels?.[label] === 'true');
  const missing: PlayhouseNodePoolKind[] = [];
  if (!pools.some((pool) => pool.name === SYSTEM_POOL_NAME)) missing.push('system');
  if (!hasLabel(PLAYROOMS_POOL_LABEL)) missing.push('playrooms');
  if (!hasLabel(PRIVILEGED_POOL_LABEL)) missing.push('privileged');
  return missing;
}
