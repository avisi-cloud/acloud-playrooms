import { PlayroomUpdateField } from './describe-changes';

export type UpdateStepKey = 'inside' | 'resources' | 'access' | 'safety' | 'review';

export type UpdateStepWithSettings = Exclude<UpdateStepKey, 'review'>;

export const UPDATE_STEP_KEYS: UpdateStepKey[] = [
  'inside',
  'resources',
  'access',
  'safety',
  'review',
];

export const UPDATE_STEP_LABELS: Record<UpdateStepKey, string> = {
  inside: 'Inside',
  resources: 'Resources',
  access: 'Access',
  safety: 'Safety',
  review: 'Review',
};

/** The settings each step edits; the same steps as creating a playroom, with only what an update can change. */
export const FIELDS_OF_UPDATE_STEP: Record<UpdateStepWithSettings, PlayroomUpdateField[]> = {
  inside: ['image'],
  resources: ['storage', 'cpuReq', 'cpuLim', 'memReq', 'memLim'],
  access: ['ports', 'moveToTailscale', 'nodePortSSH'],
  safety: [
    'capabilities',
    'capAdd',
    'readOnly',
    'ephemeral',
    'idleTimeout',
    'workspaceNamespace',
    'httpProxyImage',
    'httpProxyEnv',
    'httpProxyFiles',
    'httpProxyCAMode',
    'noWait',
    'waitTimeout',
  ],
};

export function stepOfUpdateField(field: PlayroomUpdateField): UpdateStepWithSettings {
  const step = (Object.keys(FIELDS_OF_UPDATE_STEP) as UpdateStepWithSettings[]).find((key) =>
    FIELDS_OF_UPDATE_STEP[key].includes(field),
  );
  if (!step) throw new Error(`No update step holds the setting "${field}".`);
  return step;
}

/** The steps that hold at least one of the changed settings. */
export function updateStepsWithFields(
  changedFields: PlayroomUpdateField[],
): UpdateStepWithSettings[] {
  return (Object.keys(FIELDS_OF_UPDATE_STEP) as UpdateStepWithSettings[]).filter((step) =>
    FIELDS_OF_UPDATE_STEP[step].some((field) => changedFields.includes(field)),
  );
}
