import {
  changedIdleTimeout,
  idleTimeoutLabel,
  reportedIdleTimeout,
} from '../../utils/idle-timeout';
import { DEFAULTS } from '../../data/defaults';
import { PLAYROOM_OPTION_TEXTS } from '../../data';
import { changesHttpProxyCA, workspaceNamespaceUpdate } from '../../utils/http-proxy';
import { Playroom, UpdateForm } from '../../models';
import { parseRenderedPorts, storageSizeInBytes } from '../../utils/forms';
import { describeSetting, SettingChange } from '../setting-changes/setting-changes';

export type PlayroomUpdateField = keyof UpdateForm | 'ephemeral';

function describeList(values: string[]): string {
  return (
    values
      .map((value) => value.trim())
      .filter(Boolean)
      .sort()
      .join(', ') || 'None'
  );
}

export function describeChanges(
  current: Playroom,
  form: UpdateForm,
): SettingChange<PlayroomUpdateField>[] {
  const setting = (
    field: PlayroomUpdateField,
    label: string,
    value: string | null,
    proposed: string | null,
    spec = false,
  ) => {
    const change = describeSetting(field, label, value, proposed, spec);
    const quantity = (quantity: string) =>
      field === 'cpuReq' || field === 'cpuLim'
        ? /^\d+(?:\.\d+)?m?$/.test(quantity)
          ? Number(quantity.replace(/m$/, '')) / (quantity.endsWith('m') ? 1000 : 1)
          : undefined
        : storageSizeInBytes(quantity);
    if (value && proposed && ['cpuReq', 'cpuLim', 'memReq', 'memLim', 'storage'].includes(field)) {
      const currentQuantity = quantity(value);
      if (currentQuantity !== undefined && currentQuantity === quantity(proposed))
        return { ...change, changed: false, needsNewSpec: false };
    }
    return change;
  };
  const text = (value: string) => value.trim() || null;
  const namespace = workspaceNamespaceUpdate(form);
  const currentIdleTimeout = reportedIdleTimeout(current);
  const proposedIdleTimeout = changedIdleTimeout(current, form.idleTimeout);
  const enabled = (value: boolean) => (value ? 'On' : 'Off');
  return [
    setting('image', 'Image', text(current.image), text(form.image), true),
    setting('storage', 'Storage', text(current.disk), text(form.storage)),
    setting('cpuReq', 'Guaranteed CPU', text(current.cpuReq), text(form.cpuReq), true),
    setting('cpuLim', 'Maximum CPU', text(current.cpuLim), text(form.cpuLim), true),
    setting('memReq', 'Guaranteed memory', text(current.memReq), text(form.memReq), true),
    setting('memLim', 'Maximum memory', text(current.memLim), text(form.memLim), true),
    setting('ephemeral', 'Ephemeral storage', enabled(current.ephemeral), null),
    setting(
      'idleTimeout',
      PLAYROOM_OPTION_TEXTS['idle-timeout'].label,
      currentIdleTimeout ? idleTimeoutLabel(currentIdleTimeout) : null,
      proposedIdleTimeout ? idleTimeoutLabel(proposedIdleTimeout) : null,
    ),
    setting(
      'readOnly',
      'Read-only system',
      current.system === 'read-only' ? 'On' : current.system === 'writable' ? 'Off' : null,
      form.changeReadOnly ? enabled(form.readOnly) : null,
      true,
    ),
    {
      ...setting('noWait', 'Return immediately', 'Off', form.noWait ? 'On' : null),
      comparison: false,
    },
    {
      ...setting(
        'waitTimeout',
        'Wait timeout',
        DEFAULTS.waitTimeout,
        form.waitTimeout.trim() !== DEFAULTS.waitTimeout ? text(form.waitTimeout) : null,
      ),
      comparison: false,
    },
    setting(
      'ports',
      'Forwarded ports',
      current.portForwards === undefined && !current.ports
        ? null
        : describeList(parseRenderedPorts(current.ports)),
      form.changePorts ? describeList(form.clearPorts ? [] : form.ports) : null,
    ),
    setting(
      'capabilities',
      'Capability profile',
      text(current.capabilityProfile),
      text(form.capabilities),
      true,
    ),
    setting(
      'capAdd',
      'Added capabilities',
      describeList(current.capabilityAdditions),
      form.changeCapAdd ? describeList(form.clearCapAdd ? [] : form.capAdd) : null,
      true,
    ),
    setting(
      'workspaceNamespace',
      'Kubernetes namespace',
      null,
      namespace === undefined ? null : enabled(namespace),
      true,
    ),
    ...describeHttpProxyChanges(form),
    setting('moveToTailscale', 'Exposure', null, form.moveToTailscale ? 'Tailscale' : null),
    setting(
      'nodePortSSH',
      'NodePort SSH',
      null,
      form.changeNodePortSSH ? enabled(form.nodePortSSH) : null,
    ),
  ];
}

function describeHttpProxyChanges(form: UpdateForm): SettingChange<PlayroomUpdateField>[] {
  const removeProxy = form.httpProxyImageAction === 'remove';
  const describeReplacement = (action: UpdateForm['httpProxyEnvAction']) =>
    action === 'keep' ? null : action === 'clear' ? 'Remove all' : 'Replace the whole set';
  const describeCA = () => {
    switch (form.httpProxyCAMode) {
      case 'generate':
        return 'Generate new CA';
      case 'certificate':
        return 'Use my CA certificate';
      case 'remove':
        return 'Remove CA';
      default:
        return null;
    }
  };
  return [
    describeSetting(
      'httpProxyImage',
      'HTTP proxy',
      null,
      removeProxy
        ? 'Remove proxy'
        : form.httpProxyImageAction === 'set'
          ? form.httpProxyImage.trim() || 'Set or change'
          : null,
      true,
    ),
    describeSetting(
      'httpProxyEnv',
      PLAYROOM_OPTION_TEXTS['http-proxy-env'].label,
      null,
      removeProxy ? null : describeReplacement(form.httpProxyEnvAction),
    ),
    describeSetting(
      'httpProxyFiles',
      PLAYROOM_OPTION_TEXTS['http-proxy-file'].label,
      null,
      removeProxy ? null : describeReplacement(form.httpProxyFilesAction),
    ),
    describeSetting(
      'httpProxyCAMode',
      'HTTPS inspection',
      null,
      removeProxy ? null : describeCA(),
      true,
    ),
  ];
}

export function describeHttpProxyImpact(form: UpdateForm): string {
  if (form.httpProxyImageAction === 'remove')
    return 'Removing the HTTP proxy restores direct internet access. The playroom may restart and disconnect SSH.';
  if (form.httpProxyImageAction === 'set' || changesHttpProxyCA(form))
    return 'Changing the proxy image or CA restarts the playroom and its HTTP proxy. SSH sessions disconnect.';
  if (form.httpProxyEnvAction !== 'keep' || form.httpProxyFilesAction !== 'keep')
    return 'Proxy environment variable and file changes restart only the HTTP proxy.';
  return '';
}
