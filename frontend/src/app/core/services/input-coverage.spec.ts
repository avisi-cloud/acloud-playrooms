import { describe, expect, it } from 'vitest';
import * as playhouseModels from '../../../../bindings/github.com/avisi-cloud/acloud-playrooms/backend/playhouse/models';
import * as playroomModels from '../../../../bindings/github.com/avisi-cloud/acloud-playrooms/backend/playroom/models';
import * as authModels from '../../../../bindings/github.com/avisi-cloud/acloud-playrooms/backend/auth/models';
import * as localModels from '../../../../bindings/github.com/avisi-cloud/acloud-playrooms/backend/local/models';

/**
 * The other half of the Go parity test: every field on a generated input model
 * is either wired to a control, or listed below with a reason.
 */

/** Fields the UI sets, per input model. */
const WIRED: Record<string, string[]> = {
  'auth.LoginOptions': ['Force', 'InsecureStorage', 'ExistingContext', 'NewContext'],
  'auth.ContextOptions': ['Name', 'Organisation', 'APIURL', 'IssuerURL', 'ClientID', 'HTTPProxy'],
  'local.PlayroomTemplate': ['name', 'options'],
  'local.PlayroomTemplateOptions': [
    'httpProxyImage',
    'httpProxyEnv',
    'httpProxyFiles',
    'httpProxyCAFile',
    'httpProxyGenerateCADir',
    'image',
    'storage',
    'cpuReq',
    'cpuLim',
    'memReq',
    'memLim',
    'env',
    'git',
    'copy',
    'ports',
    'proxyGroup',
    'exposure',
    'nodePortSSH',
    'capabilities',
    'capAdd',
    'ephemeral',
    'readOnly',
    'privileged',
    'workspaceNamespace',
    'noWait',
    'waitTimeout',
    'forceInstall',
  ],
  'local.ScheduleSettings': ['Enabled', 'Time', 'Days', 'IdleHours'],
  'playroom.CreateInput': [
    'HTTPProxyImage',
    'HTTPProxyEnv',
    'HTTPProxyFiles',
    'HTTPProxyCAFile',
    'HTTPProxyGenerateCADir',
    'Name',
    'Playhouse',
    'Image',
    'Storage',
    'CPURequest',
    'CPULimit',
    'MemoryRequest',
    'MemoryLimit',
    'SSHKey',
    'EnvVars',
    'ReadVariablesFromLoginShell',
    'PassGitTokens',
    'MissingEnvironmentConfirmed',
    'GitRepos',
    'Copies',
    'Ports',
    'ProxyGroup',
    'Exposure',
    'NodePortSSH',
    'Capabilities',
    'CapAdd',
    'Ephemeral',
    'ReadOnly',
    'Privileged',
    'WorkspaceNamespace',
    'NoWait',
    'WaitTimeout',
    'ForceInstall',
  ],
  'playroom.UpdateInput': [
    'HTTPProxyImage',
    'RemoveHTTPProxy',
    'ChangeHTTPProxyEnv',
    'HTTPProxyEnv',
    'ReadVariablesFromLoginShell',
    'MissingEnvironmentConfirmed',
    'ChangeHTTPProxyFiles',
    'HTTPProxyFiles',
    'HTTPProxyCAFile',
    'HTTPProxyGenerateCADir',
    'RemoveHTTPProxyCA',
    'ForceInstall',
    'Name',
    'Playhouse',
    'Image',
    'CPURequest',
    'CPULimit',
    'MemoryRequest',
    'MemoryLimit',
    'Exposure',
    'Storage',
    'Capabilities',
    'ChangeReadOnly',
    'ReadOnly',
    'ChangePorts',
    'Ports',
    'ChangeCapAdd',
    'CapAdd',
    'ChangeWorkspaceNamespace',
    'ChangeNodePortSSH',
    'NodePortSSH',
    'WorkspaceNamespace',
    'NoWait',
    'WaitTimeout',
  ],
  'playroom.DeleteInput': ['ForceInstall', 'Name', 'Playhouse', 'Force', 'NoWait', 'WaitTimeout'],
  'playroom.StartInput': ['ForceInstall', 'Name', 'Playhouse', 'NoWait'],
  'playroom.StopInput': ['ForceInstall', 'Name', 'Playhouse'],
  'playroom.HoldInput': ['ForceInstall', 'Name', 'Playhouse', 'For'],
  'playroom.OpenInput': ['Name', 'Playhouse', 'Editor', 'Via'],
  'playroom.ConnectInput': [
    'ForceInstall',
    'Name',
    'Playhouse',
    'User',
    'ForwardAgent',
    'Via',
    'Terminal',
  ],
  'playroom.ListInput': ['ForceInstall', 'Playhouse'],
  'playhouse.CreateInput': [
    'Name',
    'CloudAccount',
    'Region',
    'Environment',
    'Version',
    'UpdateChannel',
    'MaintenanceScheduleIdentity',
    'NodeType',
    'SystemNodeType',
    'PlayroomNodeType',
    'PrivilegedNodeType',
    'NodeCount',
    'MaxPlayroomNodes',
    'MaxPrivilegedNodes',
    'Exposure',
    'DefaultVia',
    'AllowIPs',
    'AllowCurrentIP',
    'TailscaleOAuthClientID',
    'TailscaleOAuthClientSecret',
    'WaitTimeout',
    'NoDefault',
  ],
  'playhouse.DeleteInput': ['Name', 'Force', 'NoWait', 'WaitTimeout'],
  'playhouse.ClusterReadInput': ['Identity'],
  'playhouse.UpdateInput': [
    'Name',
    'UpdateChannel',
    'Exposure',
    'DefaultVia',
    'ResetAllowlist',
    'RemoveIPs',
    'AllowIPs',
    'AllowCurrentIP',
    'TailscaleOAuthClientID',
    'TailscaleOAuthClientSecret',
    'MaxPlayroomNodes',
    'MaxPrivilegedNodes',
    'NodeType',
    'SystemNodeType',
    'PlayroomNodeType',
    'PrivilegedNodeType',
    'NodeCount',
    'WaitTimeout',
  ],
  'local.HealthCheckInput': ['Terminal', 'Editor', 'CheckTailscale'],
};

/**
 * Fields with no control, and why. A reason is required; "not done yet" is a
 * reason, and an honest one.
 */

const UNWIRED: Record<string, Record<string, string>> = {
  'playroom.CreateInput': {
    IdleTimeout: 'The idle timeout control in the create drawer comes with issue #368.',
  },
  'playroom.UpdateInput': {
    Force: 'Update targets a room the user is looking at; the owner guard is wanted here.',
    IdleTimeout: 'The idle timeout control in the edit drawer comes with issue #369.',
  },
  'playroom.DeleteInput': {},
  'playroom.StartInput': {
    Force: 'Starting a room you do not own is not a flow the GUI offers.',
    WaitTimeout: 'Start is always --no-wait from the GUI; the list polls until the room is ready.',
  },
  'playroom.StopInput': {
    Force: 'Stopping a room you do not own is not a flow the GUI offers.',
  },
  'playroom.HoldInput': {
    Force: 'Holding a room you do not own is not a flow the GUI offers, like stopping it.',
  },
  'playroom.OpenInput': {},
  'playroom.ConnectInput': {},
  'playroom.ListInput': {
    Mine: 'Filtered client-side for an instant toggle; re-listing per keystroke would be worse.',
  },
  'playhouse.CreateInput': {},
  'playhouse.DeleteInput': {},
  'playhouse.UpdateInput': {},
  'local.HealthCheckInput': {},
};

/** A zero-valued instance of each model, which is where the field names live. */
const MODELS: Record<string, object> = {
  'auth.LoginOptions': new authModels.LoginOptions({}),
  'auth.ContextOptions': new authModels.ContextOptions({}),
  'local.PlayroomTemplate': new localModels.PlayroomTemplate({}),
  'local.PlayroomTemplateOptions': new localModels.PlayroomTemplateOptions({}),
  'local.ScheduleSettings': new localModels.ScheduleSettings({}),
  'playroom.CreateInput': new playroomModels.CreateInput({}),
  'playroom.UpdateInput': new playroomModels.UpdateInput({}),
  'playroom.DeleteInput': new playroomModels.DeleteInput({}),
  'playroom.StartInput': new playroomModels.StartInput({}),
  'playroom.StopInput': new playroomModels.StopInput({}),
  'playroom.HoldInput': new playroomModels.HoldInput({}),
  'playroom.OpenInput': new playroomModels.OpenInput({}),
  'playroom.ConnectInput': new playroomModels.ConnectInput({}),
  'playroom.ListInput': new playroomModels.ListInput({}),
  'playhouse.ClusterReadInput': new playhouseModels.ClusterReadInput({}),
  'playhouse.CreateInput': new playhouseModels.CreateInput({}),
  'playhouse.DeleteInput': new playhouseModels.DeleteInput({}),
  'playhouse.UpdateInput': new playhouseModels.UpdateInput({}),
  'local.HealthCheckInput': new localModels.HealthCheckInput({}),
};

describe('every backend input field is either wired to the UI or explained', () => {
  for (const [name, model] of Object.entries(MODELS)) {
    describe(name, () => {
      const fields = Object.keys(model);
      const wired = WIRED[name] ?? [];
      const unwired = UNWIRED[name] ?? {};

      it('has no field that is neither wired nor explained', () => {
        const unaccounted = fields.filter((f) => !wired.includes(f) && !(f in unwired));
        expect(
          unaccounted,
          `${name} gained ${unaccounted.join(', ')}. Add a control for it, or list it in ` +
            `UNWIRED with the reason it is not exposed.`,
        ).toEqual([]);
      });

      it('does not claim to wire a field that no longer exists', () => {
        const stale = wired.filter((f) => !fields.includes(f));
        expect(
          stale,
          `${name} lists ${stale.join(', ')} as wired, but the Go struct has no such field.`,
        ).toEqual([]);
      });

      it('does not carry a reason for a field that no longer exists', () => {
        const stale = Object.keys(unwired).filter((f) => !fields.includes(f));
        expect(
          stale,
          `${name} explains ${stale.join(', ')}, which the Go struct no longer has.`,
        ).toEqual([]);
      });

      it('does not both wire and excuse the same field', () => {
        const both = wired.filter((f) => f in unwired);
        expect(both, `${name} lists ${both.join(', ')} as both wired and unwired.`).toEqual([]);
      });
    });
  }
});
