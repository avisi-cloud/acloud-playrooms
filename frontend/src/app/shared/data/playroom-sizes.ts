import type { PlayroomResources, PlayroomSize, PlayroomSizePreset } from '../models/playroom';

/**
 * The sizes Easy mode offers. Storage is not part of a size. Small and Medium
 * are parts of the playroom machine; Max has no cap, so it can use all of it.
 */
export const PLAYROOM_SIZE_PRESETS: Record<PlayroomSizePreset, PlayroomResources> = {
  small: { cpuReq: '250m', cpuLim: '2', memReq: '2Gi', memLim: '2Gi' },
  medium: { cpuReq: '500m', cpuLim: '4', memReq: '4Gi', memLim: '4Gi' },
  max: { cpuReq: '1', cpuLim: 'none', memReq: '4Gi', memLim: 'none' },
};

export const PLAYROOM_SIZE_LABELS: Record<PlayroomSize, string> = {
  defaults: 'Your default',
  small: 'Small',
  medium: 'Medium',
  max: 'Max',
  custom: 'Custom',
};
