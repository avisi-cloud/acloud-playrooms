import type { PlayroomCreateInput } from '../../../../core/services/wails-api';
import { EXPOSURES } from '../../../../shared/data';
import type { CreateForm } from '../../../../shared/models';
import { describeResourcesInPlainWords } from '../../../../shared/utils';

export type CreateStepKey = 'inside' | 'resources' | 'access' | 'safety' | 'review';

export const CREATE_STEP_LABELS: Record<CreateStepKey, string> = {
  inside: 'Inside',
  resources: 'Resources',
  access: 'Access',
  safety: 'Safety',
  review: 'Review',
};

export type CreateStepWithSettings = Exclude<CreateStepKey, 'review'>;

/** The command inputs each step edits; Name and Playhouse belong to no step. */
export const INPUT_FIELDS_OF_STEP: Record<CreateStepWithSettings, (keyof PlayroomCreateInput)[]> = {
  inside: ['Image', 'GitRepos', 'EnvVars', 'Copies'],
  resources: ['Storage', 'CPURequest', 'CPULimit', 'MemoryRequest', 'MemoryLimit'],
  access: ['Exposure', 'Ports', 'NodePortSSH', 'SSHKey', 'ProxyGroup'],
  safety: [
    'Capabilities',
    'CapAdd',
    'ReadOnly',
    'Ephemeral',
    'Privileged',
    'WorkspaceNamespace',
    'NoWait',
    'WaitTimeout',
    'ForceInstall',
  ],
};

type InputField = keyof PlayroomCreateInput;

/** The inputs that differ from the same inputs built from your defaults. */
export function inputFieldsDifferentFromDefaults(
  input: Partial<PlayroomCreateInput>,
  inputWithYourDefaults: Partial<PlayroomCreateInput>,
): InputField[] {
  return (Object.keys(input) as InputField[]).filter(
    (field) => JSON.stringify(input[field]) !== JSON.stringify(inputWithYourDefaults[field]),
  );
}

/** The steps that hold at least one of the differing inputs. */
export function stepsWithFields(changedFields: InputField[]): CreateStepWithSettings[] {
  return (Object.keys(INPUT_FIELDS_OF_STEP) as CreateStepWithSettings[]).filter((step) =>
    INPUT_FIELDS_OF_STEP[step].some((field) => changedFields.includes(field)),
  );
}

function exposureLabel(form: CreateForm): string {
  return EXPOSURES.find((exposure) => exposure.id === form.exposure)?.label ?? form.exposure;
}

function listInPlainWords(values: string[]): string {
  const filled = values.filter(Boolean);
  if (filled.length < 2) return filled.join('');
  return `${filled.slice(0, -1).join(', ')} and ${filled.at(-1)}`;
}

/** What Review says for a step that differs: only the settings that differ, as short phrases. */
export function describeStepChanges(
  step: CreateStepWithSettings,
  form: CreateForm,
  changedFields: InputField[],
): string[] {
  const changed = (...fields: InputField[]) =>
    fields.some((field) => changedFields.includes(field));
  const filledPorts = form.ports.filter(Boolean);
  const filledCapAdd = form.capAdd.filter(Boolean);
  const phrases: [boolean, string][] = [];
  switch (step) {
    case 'inside':
      return [];
    case 'resources':
      return [`${describeResourcesInPlainWords(form)} · ${form.storage} disk`];
    case 'access':
      phrases.push(
        [changed('Exposure'), form.exposure ? exposureLabel(form) : 'Playhouse default'],
        [
          changed('Ports'),
          filledPorts.length
            ? `${filledPorts.length === 1 ? 'port' : 'ports'} ${listInPlainWords(filledPorts)}`
            : 'no ports',
        ],
        [
          changed('NodePortSSH'),
          form.nodePortSSH ? 'SSH over a NodePort' : 'no SSH over a NodePort',
        ],
        [changed('SSHKey'), form.sshKey ? 'SSH key set' : 'SSH key from your defaults'],
        [
          changed('ProxyGroup'),
          form.proxyGroup ? `proxy group ${form.proxyGroup}` : 'no proxy group',
        ],
      );
      break;
    case 'safety':
      phrases.push(
        [
          changed('Capabilities'),
          form.capabilities ? `${form.capabilities} capabilities` : 'your default capabilities',
        ],
        [changed('CapAdd'), `${filledCapAdd.length} added capabilities`],
        [changed('ReadOnly'), form.readOnly ? 'read-only system files' : 'writable system files'],
        [
          changed('Ephemeral'),
          form.ephemeral ? 'disposable home folder' : 'persistent home folder',
        ],
        [
          changed('WorkspaceNamespace'),
          form.workspaceNamespace ? 'own Kubernetes namespace' : 'no Kubernetes namespace',
        ],
        [changed('Privileged'), form.privileged ? 'privileged' : 'not privileged'],
        [changed('NoWait'), form.noWait ? "doesn't wait" : 'waits for it'],
        [changed('WaitTimeout'), `waits up to ${form.waitTimeout}`],
        [
          changed('ForceInstall'),
          form.forceInstall ? 'signs in to the playhouse again' : 'no new sign-in',
        ],
      );
      break;
  }
  return phrases.filter(([isChanged]) => isChanged).map(([, text]) => text);
}

const WAIT_TIMEOUT_STEP_MINUTES = 5;
const WAIT_TIMEOUT_MAXIMUM_MINUTES = 120;

/** Whole minutes of a plain `20m` or `1h` style value; anything else is not stepped. */
export function waitTimeoutMinutes(waitTimeout: string): number | null {
  const match = /^(?:(\d+)h)?(?:(\d+)m)?$/.exec(waitTimeout.trim());
  if (!match || (!match[1] && !match[2])) return null;
  return Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0);
}

/** The next multiple of five minutes up or down, kept between five minutes and two hours. */
export function steppedWaitTimeout(waitTimeout: string, direction: 1 | -1): string | null {
  const minutes = waitTimeoutMinutes(waitTimeout);
  if (minutes === null) return null;
  const stepped =
    direction === 1
      ? (Math.floor(minutes / WAIT_TIMEOUT_STEP_MINUTES) + 1) * WAIT_TIMEOUT_STEP_MINUTES
      : (Math.ceil(minutes / WAIT_TIMEOUT_STEP_MINUTES) - 1) * WAIT_TIMEOUT_STEP_MINUTES;
  const limited = Math.min(
    WAIT_TIMEOUT_MAXIMUM_MINUTES,
    Math.max(WAIT_TIMEOUT_STEP_MINUTES, stepped),
  );
  return `${limited}m`;
}

/** "10 min" for a value that steps, the value itself otherwise. */
export function describeWaitTimeout(waitTimeout: string): string {
  const minutes = waitTimeoutMinutes(waitTimeout);
  return minutes === null ? waitTimeout : `${minutes} min`;
}

/** Review's closing line: the steps that were left alone, then everything else. */
export function describeStepsUsingDefaults(unchangedStepLabels: string[]): string {
  if (!unchangedStepLabels.length) return 'Everything else uses your defaults.';
  return `${listInPlainWords([...unchangedStepLabels, 'everything else'])} use your defaults.`;
}
