import { PlayhouseEntry } from '../../../../core/services/wails-api';
import {
  describeSetting,
  SettingChange,
} from '../../../../shared/components/setting-changes/setting-changes';
import type { PlayhouseNodePoolKind } from './missing-node-pools';
import type { UpdatePlayhouseForm } from './update-playhouse-drawer';

export type PlayhouseUpdateField = keyof UpdatePlayhouseForm | 'layout';

/** What the form says about the pools the update adds: nothing unless one is missing and a choice was made. */
function describeAddedPools(
  form: UpdatePlayhouseForm,
  missing: PlayhouseNodePoolKind[],
): SettingChange<PlayhouseUpdateField>[] {
  const typeOf = (value: string) => value.trim();
  const addedPool = (
    field: PlayhouseUpdateField,
    kind: PlayhouseNodePoolKind,
    details: (string | false)[],
  ): SettingChange<PlayhouseUpdateField>[] => {
    const chosen = details.filter((detail): detail is string => Boolean(detail));
    if (!missing.includes(kind) || !chosen.length) return [];
    const label = `Adds the ${kind} machine pool (${chosen.join(', ')})`;
    return [{ ...describeSetting(field, label, null, label), comparison: false }];
  };
  const fallbackType = typeOf(form.nodeType);
  const fallbackLabel = `Adds the missing machine pools (type ${fallbackType})`;
  return [
    ...addedPool('systemNodeType', 'system', [
      typeOf(form.systemNodeType) && `type ${typeOf(form.systemNodeType)}`,
      form.nodeCount > 0 && `${form.nodeCount} ${form.nodeCount === 1 ? 'machine' : 'machines'}`,
    ]),
    ...addedPool('playroomNodeType', 'playrooms', [
      typeOf(form.playroomNodeType) && `type ${typeOf(form.playroomNodeType)}`,
    ]),
    ...addedPool('privilegedNodeType', 'privileged', [
      typeOf(form.privilegedNodeType) && `type ${typeOf(form.privilegedNodeType)}`,
    ]),
    ...(missing.length > 1 && fallbackType
      ? [{ ...describeSetting('nodeType', fallbackLabel, null, fallbackLabel), comparison: false }]
      : []),
  ];
}

export function describeChanges(
  current: PlayhouseEntry | null,
  form: UpdatePlayhouseForm,
  missingPools: PlayhouseNodePoolKind[] = [],
): SettingChange<PlayhouseUpdateField>[] {
  const setting = (field: PlayhouseUpdateField, label: string, proposed: string | null) =>
    describeSetting(field, label, null, proposed);
  const action = (field: PlayhouseUpdateField, label: string, proposed: string | null) => ({
    ...setting(field, label, proposed),
    comparison: false,
  });
  const text = (value: string) => value.trim() || null;
  const list = (values: string[]) =>
    text(
      values
        .map((value) => value.trim())
        .filter(Boolean)
        .join(', '),
    );
  return [
    setting('exposure', 'How playrooms are reached', text(form.exposure)),
    setting('defaultVia', 'Default connection path', text(form.defaultVia)),
    setting(
      'tailscaleOAuthClientID',
      'OAuth client ID',
      form.exposure === 'tailscale' && text(form.tailscaleOAuthClientID)
        ? 'Replacement supplied'
        : null,
    ),
    setting(
      'tailscaleOAuthClientSecret',
      'OAuth client secret',
      form.exposure === 'tailscale' && text(form.tailscaleOAuthClientSecret)
        ? 'Replacement supplied'
        : null,
    ),
    action(
      'allowCurrentIP',
      'Add my current public IP',
      form.allowCurrentIP ? 'Add current IP' : null,
    ),
    action('allowIPs', 'Add IP addresses or ranges', list(form.allowIPs)),
    action('removeIPs', 'Remove IP addresses or ranges', list(form.removeIPs)),
    action('resetAllowlist', 'Clear the allowlist first', form.resetAllowlist ? 'Clear' : null),
    setting('updateChannel', 'Update channel', text(form.updateChannel)),
    setting(
      'maxPlayroomNodes',
      'Playroom machines, at most',
      form.maxPlayroomNodes > 0 ? String(form.maxPlayroomNodes) : null,
    ),
    setting(
      'maxPrivilegedNodes',
      'Privileged machines, at most',
      form.maxPrivilegedNodes > 0 ? String(form.maxPrivilegedNodes) : null,
    ),
    ...describeAddedPools(form, missingPools),
    {
      ...describeSetting('waitTimeout', 'Wait until it’s ready', '20m', form.waitTimeout),
      comparison: false,
    },
    describeSetting(
      'layout',
      'Layout version',
      current?.LayoutVersion == null ? null : String(current?.LayoutVersion),
      null,
    ),
  ];
}
