import { allFeaturesAvailable, featuresNeedingAcloud042 } from '../../../core/dummy/fixtures';
import { PlayroomDefaultsService } from '../../../core/services/playroom-defaults';
import type { IdleStop } from '../../models/playroom';
import { AcloudSessionService } from '../../../core/services/acloud-session';
import { SimpleChange } from '@angular/core';
import { describeHttpProxyImpact, describeChanges } from './describe-changes';
import { TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { PlayroomLifecycleService } from '../../../core/services/playroom-lifecycle';
import { PlayroomStateService } from '../../../core/services/playroom-state';
import { UiSessionService } from '../../../core/services/ui-session';
import { ToastService } from '../../../core/services/toast';
import { wailsApi } from '../../../core/services/wails-api';
import { Playroom, UpdateForm } from '../../models';
import { blankUpdateForm } from '../../utils';
import { PlayroomUpdateDrawerComponent } from './playroom-update-drawer';

function room(disk: string): Playroom {
  return {
    name: 'demo',
    owner: 'sem@avisi.nl',
    status: 'ready',
    rawStatus: '',
    ageMin: 5,
    disk,
    diskType: 'persistent',
    host: '',
    image: 'claude-code',
    cpuReq: '250m',
    cpuLim: '4',
    memReq: '2Gi',
    memLim: '2Gi',
    ports: '',
    system: 'read-only',
    capabilityProfile: 'minimal',
    capabilityAdditions: [],
    outdated: false,
    idleStop: null,
    playhouse: 'playhouse-demo',
    ephemeral: false,
    env: [],
    git: [],
    copy: [],
  };
}

function drawerFor(disk: string) {
  const component = TestBed.createComponent(PlayroomUpdateDrawerComponent).componentInstance;
  component.room = room(disk);
  component.form = blankUpdateForm(component.room);
  return component;
}

function idleStop(state: IdleStop['state'], timeout: string): IdleStop {
  return {
    state,
    timeout,
    stopsAt: null,
    stoppedAt: null,
    holdUntil: null,
    lastActivity: null,
    lastReason: '',
  };
}

describe('Edit playroom drawer', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PlayroomUpdateDrawerComponent],
      providers: [MessageService],
    }).compileComponents();
  });

  afterEach(() => vi.restoreAllMocks());

  it('sends an idle-timeout-only edit through preview and Save changes without a restart notice', () => {
    vi.spyOn(TestBed.inject(AcloudSessionService), 'featureSupport').mockReturnValue(
      allFeaturesAvailable.IdleStop,
    );
    const component = drawerFor('20Gi');
    component.room!.idleStop = idleStop('on', '60m');
    const startUpdate = vi
      .spyOn(TestBed.inject(PlayroomLifecycleService), 'startUpdate')
      .mockReturnValue(true);
    expect(component.idleTimeout()).toBe('60m');

    component.form.idleTimeout = '1h';
    expect(component.previewInput()).not.toHaveProperty('IdleTimeout');
    expect(component.reviewRows()).toHaveLength(0);

    component.form.idleTimeout = '4h';
    expect(component.previewInput().IdleTimeout).toBe('4h');
    expect(component.reviewRows()).toEqual([
      { field: 'idleTimeout', step: 'safety', label: 'Idle stop', summary: '1 hour → 4 hours' },
    ]);
    expect(component.needsNewSpec()).toBe(false);
    expect(component.idleTimeoutAppliesWithoutRestart()).toBe(true);
    component.form.cpuLim = '2';
    expect(component.idleTimeoutAppliesWithoutRestart()).toBe(false);
    component.form.cpuLim = component.room!.cpuLim;
    component.save();
    expect(startUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ idleTimeout: '4h' }),
      false,
      [],
    );
  });

  it('explains the configured default and lets a room without a timeout opt out', async () => {
    vi.spyOn(TestBed.inject(AcloudSessionService), 'featureSupport').mockReturnValue(
      allFeaturesAvailable.IdleStop,
    );
    const component = drawerFor('20Gi');
    component.room!.idleStop = idleStop('no-reporter', '');
    vi.spyOn(wailsApi, 'getPlayroomDefaults').mockResolvedValue([
      { Key: 'idle-timeout', Value: '4h', Builtin: '1h', Source: 'config' },
    ]);
    await TestBed.inject(PlayroomDefaultsService).loadConfiguredDefaultsOnce();
    expect(component.idleTimeout()).toBeUndefined();
    expect(component.idleTimeoutMigrationNotice()).toBe(
      'This update turns on idle stop (after 4 hours) and restarts the room once. Choose Never to keep it running.',
    );
    expect(component.previewInput()).not.toHaveProperty('IdleTimeout');

    component.form.idleTimeout = 'off';
    expect(component.previewInput().IdleTimeout).toBe('off');
    expect(component.idleTimeoutMigrationNotice()).toContain('Idle stop stays off');
    expect(component.idleTimeoutAppliesWithoutRestart()).toBe(false);
    component.room!.idleStop = idleStop('no-reporter', '1h');
    expect(component.idleTimeoutMigrationNotice()).toBe('');
    expect(component.idleTimeoutAppliesWithoutRestart()).toBe(true);
  });

  it('qualifies the restart message when an outdated room reports off without a timeout', () => {
    vi.spyOn(TestBed.inject(AcloudSessionService), 'featureSupport').mockReturnValue(
      allFeaturesAvailable.IdleStop,
    );
    const component = drawerFor('20Gi');
    component.room!.idleStop = idleStop('off', '');
    expect(component.idleTimeout()).toBe('off');
    expect(component.idleTimeoutMigrationNotice()).toBe('');

    component.room!.outdated = true;
    expect(component.idleTimeout()).toBeUndefined();
    expect(component.idleTimeoutMigrationNotice()).toContain(
      'If this room has never had an idle timeout',
    );
    component.form.idleTimeout = 'off';
    expect(component.previewInput().IdleTimeout).toBe('off');
  });

  it('blocks invalid durations and omits the idle timeout for ephemeral rooms or an older acloud', () => {
    const featureSupport = vi
      .spyOn(TestBed.inject(AcloudSessionService), 'featureSupport')
      .mockReturnValue(allFeaturesAvailable.IdleStop);
    const component = drawerFor('20Gi');
    component.form.idleTimeout = '10m';
    expect(component.blockingError()).toContain('at least 15 minutes');

    component.form.idleTimeout = '4h';
    component.room!.ephemeral = true;
    expect(component.previewInput()).not.toHaveProperty('IdleTimeout');
    component.room!.ephemeral = false;
    featureSupport.mockReturnValue(featuresNeedingAcloud042.IdleStop);
    expect(component.idleTimeoutDisabledHint()).toBe(featuresNeedingAcloud042.IdleStop.Hint);
    expect(component.previewInput()).not.toHaveProperty('IdleTimeout');
    expect(component.reviewRows()).toHaveLength(0);
  });

  // "3" is on its way to "30Gi"; calling it too small while it is typed would
  // flash an error at every keystroke.
  it('waits until the storage field is left before calling a size too small', () => {
    const component = drawerFor('20Gi');
    component.form.storage = '3';
    expect(component.storageError()).toBe('');
    expect(component.blockingError()).toBe('');

    component.storageTouched = true;
    expect(component.storageError()).toBe('Storage can only grow: pick more than 20Gi.');
    expect(component.blockingError()).toBe(component.storageError());
  });

  it('counts draft changes and clears them when discarded', () => {
    const component = drawerFor('20Gi');
    expect(component.changeCount()).toBe(0);
    component.form.storage = '40Gi';
    expect(component.changeCount()).toBe(1);
    expect(component.needsNewSpec()).toBe(false);
    component.form.memLim = '8Gi';
    expect(component.changeCount()).toBe(2);
    expect(component.needsNewSpec()).toBe(true);
    component.discardDraft();
    expect(component.changeCount()).toBe(0);
    expect(component.needsNewSpec()).toBe(false);
    component.room = { ...component.room!, outdated: true };
    expect(component.needsNewSpec()).toBe(true);
  });

  it('puts a dot on the step of each changed setting', () => {
    const component = drawerFor('20Gi');
    const dots = () =>
      component
        .stepTabs()
        .filter((tab) => tab.changed)
        .map((tab) => tab.key);
    expect(dots()).toEqual([]);
    component.form.storage = '40Gi';
    component.form.image = 'another-image';
    expect(dots()).toEqual(['resources']);
    component.form.moveToTailscale = true;
    component.form.noWait = true;
    expect(dots()).toEqual(['resources', 'access', 'safety']);
    component.discardDraft();
    expect(dots()).toEqual([]);
  });

  it('names the steps Tool and size, Access, Safety and Review', () => {
    const component = drawerFor('20Gi');
    expect(component.stepTabs().map((tab) => tab.label)).toEqual([
      'Tool and size',
      'Access',
      'Safety',
      'Review',
    ]);
  });

  it('lists an image change in Review with a link to the Tool and size step', () => {
    const component = drawerFor('20Gi');
    component.form.image = 'another-image';
    expect(component.reviewRows()).toEqual([
      expect.objectContaining({ field: 'image', step: 'resources', label: 'Image' }),
    ]);
    component.editStep('review');
    component.editStep(component.reviewRows()[0].step);
    expect(component.stepKey()).toBe('resources');
  });

  it('lists one Review row per changed setting with its step', () => {
    const component = drawerFor('20Gi');
    expect(component.reviewRows()).toEqual([]);
    component.form.memLim = '8Gi';
    component.form.changePorts = true;
    component.form.ports = ['8080'];
    component.form.moveToTailscale = true;
    component.form.noWait = true;
    expect(component.reviewRows()).toEqual([
      { field: 'memLim', step: 'resources', label: 'Maximum memory', summary: '2Gi → 8Gi' },
      { field: 'noWait', step: 'safety', label: 'Return immediately', summary: 'On' },
      { field: 'ports', step: 'access', label: 'Forwarded ports', summary: '8080' },
      { field: 'moveToTailscale', step: 'access', label: 'Exposure', summary: 'Tailscale' },
    ]);
  });

  it('walks the steps and jumps to the step of a Review row', () => {
    const component = drawerFor('20Gi');
    expect(component.stepKey()).toBe('resources');
    expect(component.nextStepLabel()).toBe('Access');
    component.next();
    expect(component.stepKey()).toBe('access');
    component.previous();
    component.editStep('review');
    expect(component.stepKey()).toBe('review');
    component.next();
    expect(component.stepKey()).toBe('review');
    component.editStep('safety');
    expect(component.stepKey()).toBe('safety');
  });

  it('reads the size from the room values: the built-in defaults are Your default', () => {
    expect(drawerFor('20Gi').sizeChoice()).toBe('defaults');
  });

  it('reads values that match no size as Custom', () => {
    const component = drawerFor('20Gi');
    component.form.cpuLim = '3';
    expect(component.sizeChoice()).toBe('custom');
  });

  it('sets the four values of a size tile and reads the size back from them', () => {
    const component = drawerFor('20Gi');
    component.chooseSize('small');
    expect(component.form).toMatchObject({
      cpuReq: '250m',
      cpuLim: '2',
      memReq: '2Gi',
      memLim: '2Gi',
    });
    expect(component.sizeChoice()).toBe('small');
    component.chooseSize('max');
    expect(component.form).toMatchObject({ cpuLim: 'none', memLim: 'none' });
    expect(component.sizeChoice()).toBe('max');
  });

  it('keeps Custom chosen until a slider moves, then reads the size from the values again', () => {
    const component = drawerFor('20Gi');
    component.chooseSize('small');
    component.chooseSize('custom');
    expect(component.sizeChoice()).toBe('custom');
    component.changeResource('cpuLim', '2');
    expect(component.sizeChoice()).toBe('small');
    component.changeResource('cpuLim', '3');
    expect(component.sizeChoice()).toBe('custom');
  });

  it('does not change the disk when a size is chosen', () => {
    const component = drawerFor('20Gi');
    component.chooseSize('medium');
    expect(component.form.storage).toBe('');
  });

  it('shows the room size on the disk slider and keeps the size when the same is picked', () => {
    const component = drawerFor('20Gi');
    expect(component.storageShown()).toBe('20Gi');
    component.changeStorage('40Gi');
    expect(component.form.storage).toBe('40Gi');
    expect(component.storageShown()).toBe('40Gi');
    expect(component.storageTouched).toBe(true);
    component.changeStorage('20Gi');
    expect(component.form.storage).toBe('');
    expect(component.changeCount()).toBe(0);
  });

  it('counts run options by name without comparing them', () => {
    const component = drawerFor('20Gi');
    component.form.noWait = true;
    component.form.waitTimeout = '30m';
    expect(component.changeCount()).toBe(2);
    expect(component.comparisonFor('noWait')).toBe('');
    expect(component.comparisonFor('waitTimeout')).toBe('');
  });

  it('allows a size that grows the volume', () => {
    const component = drawerFor('20Gi');
    component.form.storage = '30Gi';
    component.storageTouched = true;
    expect(component.blockingError()).toBe('');
  });

  it('leaves the size to acloud when the current size is unknown', () => {
    const component = drawerFor('');
    component.form.storage = '1Gi';
    component.storageTouched = true;
    expect(component.storageError()).toBe('');
  });

  it('names the deletion on the Save button while the namespace is being removed', () => {
    const component = drawerFor('20Gi');
    expect(component.saveButtonLabel()).toBe('Save changes');
    expect(component.saveButtonSeverity()).toBeNull();

    component.form.changeWorkspaceNamespace = true;
    component.form.workspaceNamespace = false;
    expect(component.saveButtonLabel()).toBe('Save and delete namespace');
    expect(component.saveButtonSeverity()).toBe('danger');
  });

  it('keeps the current profile first, and has a hint for every profile', () => {
    const options = drawerFor('20Gi').capabilitiesOptions;
    expect(options[0].id).toBe('');
    expect(options.every((option) => option.hint.length > 0)).toBe(true);
  });

  it('closes before updating finishes and keeps the operation alive after destruction', async () => {
    const state = TestBed.inject(PlayroomStateService);
    state.selectPlayhouse('playhouse-demo');
    state.setRooms([room('20Gi')]);
    const actions = TestBed.inject(PlayroomLifecycleService);
    TestBed.tick();
    vi.spyOn(actions, 'reload').mockResolvedValue([]);
    const toast = vi.spyOn(TestBed.inject(ToastService), 'toast');
    let finishCommand = () => {};
    vi.spyOn(wailsApi, 'updatePlayroom').mockReturnValue(
      new Promise<void>((resolve) => {
        finishCommand = resolve;
      }),
    );
    const fixture = TestBed.createComponent(PlayroomUpdateDrawerComponent);
    const component = fixture.componentInstance;
    component.form = blankUpdateForm(room('20Gi'));
    component.visible = true;
    const visibleChange = vi.fn();
    component.visibleChange.subscribe(visibleChange);

    component.save();

    expect(component.visible).toBe(false);
    expect(visibleChange).toHaveBeenCalledWith(false);
    expect(actions.pendingOperation('demo')).toBe('Updating');
    fixture.destroy();
    finishCommand();
    await vi.waitFor(() => expect(actions.pendingOperation('demo')).toBe(''));
    expect(toast).toHaveBeenCalledWith('Updated "demo"', 'ok', expect.any(String));
    expect(TestBed.inject(UiSessionService).recall('update:demo')).toBeUndefined();
  });

  it('reopens on Safety after a missing configuration and submits the completed repair', async () => {
    const current = room('20Gi');
    const state = TestBed.inject(PlayroomStateService);
    state.selectPlayhouse(current.playhouse);
    state.setRooms([current]);
    const actions = TestBed.inject(PlayroomLifecycleService);
    TestBed.tick();
    vi.spyOn(actions, 'reload').mockResolvedValue([]);
    vi.spyOn(TestBed.inject(AcloudSessionService), 'featureSupport').mockReturnValue({
      Available: true,
      Hint: '',
      FirstVersion: '0.42.0',
    });
    const update = vi
      .spyOn(wailsApi, 'updatePlayroom')
      .mockRejectedValueOnce(
        new Error("the configuration of this playroom's HTTP proxy is missing"),
      )
      .mockResolvedValue(undefined);
    vi.spyOn(wailsApi, 'getEnvironmentPresence').mockResolvedValue([
      { Key: 'PROXY_TOKEN', Set: false },
    ]);
    const component = drawerFor('20Gi');
    component.visible = true;
    component.save();
    await vi.waitFor(() => expect(actions.pendingOperation(current.name)).toBe(''));

    component.visible = true;
    component.ngOnChanges({ visible: new SimpleChange(false, true, false) });
    expect(component.stepKey()).toBe('safety');
    expect(component.repairingHttpProxy).toBe(true);
    expect(component.blockingError()).toContain('both proxy environment variables and files');

    component.form.httpProxyEnvAction = 'replace';
    component.form.httpProxyEnv = ['PROXY_TOKEN'];
    component.form.httpProxyFilesAction = 'clear';
    component.form.httpProxyCAMode = 'generate';
    component.form.httpProxyGenerateCADir = '/etc/proxy/ca';
    component.save();
    await vi.waitFor(() =>
      expect(component.missingProxyEnvironmentKeys()).toEqual(['PROXY_TOKEN']),
    );
    expect(update).toHaveBeenCalledTimes(1);
    component.confirmMissingProxyEnvironment();
    expect(update).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({
        ChangeHTTPProxyEnv: true,
        HTTPProxyEnv: ['PROXY_TOKEN'],
        ChangeHTTPProxyFiles: true,
        HTTPProxyFiles: [],
        HTTPProxyGenerateCADir: '/etc/proxy/ca',
        MissingEnvironmentConfirmed: ['PROXY_TOKEN'],
      }),
    );
    await vi.waitFor(() => expect(actions.httpProxyConfigMissing(current.name)).toBe(false));
  });

  it('allows dismissal while the room is still being updated', async () => {
    TestBed.inject(PlayroomStateService).selectPlayhouse('playhouse-demo');
    const actions = TestBed.inject(PlayroomLifecycleService);
    TestBed.tick();
    vi.spyOn(actions, 'reload').mockResolvedValue([]);
    let finishCommand = () => {};
    vi.spyOn(wailsApi, 'updatePlayroom').mockReturnValue(
      new Promise<void>((resolve) => {
        finishCommand = resolve;
      }),
    );
    const component = drawerFor('20Gi');
    actions.startUpdate(component.form);
    component.visible = true;
    expect(component.submitting).toBe(true);
    component.close();
    expect(component.visible).toBe(false);
    finishCommand();
    await vi.waitFor(() => expect(actions.pendingOperation('demo')).toBe(''));
  });
});

describe('describeChanges for a playroom', () => {
  it('starts with every setting unchanged and keeps unknown values unknown', () => {
    const current = room('20Gi');
    const changes = describeChanges(current, blankUpdateForm(current));
    expect(changes.every((change) => !change.changed)).toBe(true);
    expect(changes.find((change) => change.field === 'workspaceNamespace')?.current).toBeNull();
    expect(changes.find((change) => change.field === 'ephemeral')?.current).toBe('Off');
  });

  it.each([
    ['image', { image: 'another-image' }, true],
    ['storage', { storage: '40Gi' }, false],
    ['cpuReq', { cpuReq: '1' }, true],
    ['cpuLim', { cpuLim: '8' }, true],
    ['memReq', { memReq: '4Gi' }, true],
    ['memLim', { memLim: '8Gi' }, true],
    ['readOnly', { changeReadOnly: true, readOnly: false }, true],
    ['ports', { changePorts: true, ports: ['8080'] }, false],
    ['capabilities', { capabilities: 'standard' }, true],
    ['capAdd', { changeCapAdd: true, capAdd: ['NET_ADMIN'] }, true],
    ['workspaceNamespace', { changeWorkspaceNamespace: true }, true],
    ['moveToTailscale', { moveToTailscale: true }, false],
    ['nodePortSSH', { changeNodePortSSH: true }, false],
    ['noWait', { noWait: true }, false],
    ['waitTimeout', { waitTimeout: '30m' }, false],
  ] as const)('describes %s and its restart impact', (field, edit, needsNewSpec) => {
    const current = room('20Gi');
    const form = { ...blankUpdateForm(current), ...edit } as UpdateForm;
    const change = describeChanges(current, form).find((change) => change.field === field);
    expect(change).toMatchObject({ changed: true, needsNewSpec });
    expect(describeChanges(current, form).filter((change) => change.changed)).toHaveLength(1);
  });

  it('does not count equivalent quantities or blank keep-current fields', () => {
    const current = room('20Gi');
    const form = blankUpdateForm(current);
    Object.assign(form, {
      cpuReq: '0.25',
      cpuLim: '4000m',
      memReq: '2048Mi',
      storage: '20480Mi',
      image: ' ',
    });
    expect(describeChanges(current, form).every((change) => !change.changed)).toBe(true);
  });

  it('describes proxy-only changes without exposing values', () => {
    const current = room('20Gi');
    const form = {
      ...blankUpdateForm(current),
      httpProxyEnvAction: 'replace',
      httpProxyEnv: ['KEY=sample-value'],
      httpProxyFilesAction: 'clear',
    } as const;
    const editing = { ...form, httpProxyEnv: [...form.httpProxyEnv] };
    const changes = describeChanges(current, editing).filter((change) => change.changed);
    expect(changes).toMatchObject([
      {
        field: 'httpProxyEnv',
        current: null,
        proposed: 'Replace the whole set',
        needsNewSpec: false,
      },
      { field: 'httpProxyFiles', current: null, proposed: 'Remove all', needsNewSpec: false },
    ]);
    expect(JSON.stringify(changes)).not.toContain('sample-value');
    expect(describeHttpProxyImpact(editing)).toContain('restart only the HTTP proxy');
  });

  it('describes the room and proxy restart, and suppresses other proxy edits on removal', () => {
    const current = room('20Gi');
    const form = blankUpdateForm(current);
    form.httpProxyImageAction = 'set';
    form.httpProxyImage = 'proxy:2';
    form.httpProxyCAMode = 'remove';
    expect(describeChanges(current, form).filter((change) => change.changed)).toMatchObject([
      { field: 'workspaceNamespace', proposed: 'Off', needsNewSpec: true },
      { field: 'httpProxyImage', proposed: 'proxy:2', needsNewSpec: true },
      { field: 'httpProxyCAMode', proposed: 'Remove CA', needsNewSpec: true },
    ]);
    expect(describeHttpProxyImpact(form)).toContain('restarts the playroom and its HTTP proxy');
    form.httpProxyImageAction = 'remove';
    expect(describeChanges(current, form).filter((change) => change.changed)).toMatchObject([
      { field: 'httpProxyImage', proposed: 'Remove proxy', needsNewSpec: true },
    ]);
    expect(describeHttpProxyImpact(form)).toContain('restores direct internet access');
  });

  it('compares replacement lists without counting blank rows or order', () => {
    const current = {
      ...room('20Gi'),
      ports: '80 → 3000, 8080',
      capabilityAdditions: ['NET_ADMIN', 'SYS_PTRACE'],
    };
    const form = blankUpdateForm(current);
    Object.assign(form, {
      changePorts: true,
      ports: ['8080', '80:3000', ''],
      changeCapAdd: true,
      capAdd: ['SYS_PTRACE', ' NET_ADMIN ', ''],
    });
    expect(describeChanges(current, form).every((change) => !change.changed)).toBe(true);
    Object.assign(form, { clearPorts: true, clearCapAdd: true });
    expect(
      describeChanges(current, form)
        .filter((change) => change.changed)
        .map((change) => change.proposed),
    ).toEqual(['None', 'None']);
  });

  it('compares an explicitly unchanged read-only setting and leaves missing system unknown', () => {
    const current = room('20Gi');
    const form = { ...blankUpdateForm(current), changeReadOnly: true };
    expect(
      describeChanges(current, form).find((change) => change.field === 'readOnly')?.changed,
    ).toBe(false);
    expect(
      describeChanges({ ...current, system: '' }, form).find(
        (change) => change.field === 'readOnly',
      ),
    ).toMatchObject({ current: null, changed: true });
  });
});
