import { Playroom } from '../models';
import { renderCapabilities } from './playroom-outdated';
import { parseResourceQuantity } from './requested-resources';
import { describePlayroomUsage } from './playroom-usage';

const RESOURCES_DETAIL_FIELDS = ['image', 'cpu', 'memory', 'homeFolderUsage'] as const;

const STORAGE_AND_SECURITY_DETAIL_FIELDS = [
  'homeFolder',
  'storageType',
  'systemFiles',
  'capabilities',
] as const;

/** Room detail rows that fold away while acloud reports no value for them. */
export type FoldableDetailField =
  | (typeof RESOURCES_DETAIL_FIELDS)[number]
  | (typeof STORAGE_AND_SECURITY_DETAIL_FIELDS)[number]
  | 'created'
  | 'age';

/** Sections without an always-shown row, so they can fold completely. */
export type FullyFoldableDetailSection = 'resources' | 'storageAndSecurity';

export const FULLY_FOLDABLE_DETAIL_SECTIONS: Record<
  FullyFoldableDetailSection,
  readonly FoldableDetailField[]
> = {
  resources: RESOURCES_DETAIL_FIELDS,
  storageAndSecurity: STORAGE_AND_SECURITY_DETAIL_FIELDS,
};

/** Age is derived from the creation time, so both are unreported together. */
export function unreportedDetailFields(room: Playroom): FoldableDetailField[] {
  const usage = describePlayroomUsage(room);
  const reservations = describeResourceReservations(room);
  const reported: Record<FoldableDetailField, boolean> = {
    image: !!room.image,
    cpu:
      usage.cpu !== null || reservations.cpu.reserved !== null || reservations.cpu.limit !== null,
    memory:
      usage.memory !== null ||
      reservations.memory.reserved !== null ||
      reservations.memory.limit !== null,
    homeFolderUsage: usage.disk !== null,
    homeFolder: !!room.disk,
    storageType: !!room.diskType,
    systemFiles: !!room.system,
    capabilities: !!renderCapabilities(room),
    created: !!room.createdAt,
    age: !!room.createdAt,
  };
  return (Object.keys(reported) as FoldableDetailField[]).filter((field) => !reported[field]);
}

/** Keep reported quantities and explicit unset values distinct from unknown values. */
export function describeResourceReservations(room: Playroom) {
  const reportedQuantity = (quantity: string): string | null => {
    const value = quantity.trim();
    return value === 'none' || parseResourceQuantity(value) !== null ? value : null;
  };
  return {
    cpu: { reserved: reportedQuantity(room.cpuReq), limit: reportedQuantity(room.cpuLim) },
    memory: { reserved: reportedQuantity(room.memReq), limit: reportedQuantity(room.memLim) },
  };
}
