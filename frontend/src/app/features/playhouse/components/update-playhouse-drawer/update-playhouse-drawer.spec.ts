import { describeChanges } from './describe-changes';
import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { UpdatePlayhouseDrawerComponent } from './update-playhouse-drawer';
import { NodePoolDetails, PlayhouseEntry, wailsApi } from '../../../../core/services/wails-api';

const playhouse = { Slug: 'playhouse-e2e-default', Identity: 'identity-1' } as PlayhouseEntry;
function pool(name: string, labels: Record<string, string>): NodePoolDetails {
  return { name, labels } as unknown as NodePoolDetails;
}
const systemPool = pool('system', {});
const playroomsPool = pool('playrooms', { playroom: 'true' });
const privilegedPool = pool('playrooms-privileged', { 'playroom-privileged': 'true' });

function drawer() {
  const fixture = TestBed.createComponent(UpdatePlayhouseDrawerComponent);
  fixture.componentInstance.playhouse = playhouse;
  return fixture.componentInstance;
}

describe('Update playhouse drawer', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [UpdatePlayhouseDrawerComponent],
      providers: [MessageService],
    }).compileComponents();
  });

  // The command takes NAME without the prefix and adds it back itself, so
  // passing the slug would ask for playhouse-playhouse-e2e-default.
  it('strips the playhouse- prefix for the command', () => {
    expect(drawer().shortName()).toBe('e2e-default');
  });

  // Nothing chosen means "leave it alone", so Apply stays disabled until a
  // setting actually differs.
  it('has no changes until something is set', () => {
    const component = drawer();
    expect(component.hasChanges()).toBe(false);
    component.form.maxPlayroomNodes = 5;
    expect(component.hasChanges()).toBe(true);
  });

  describe('footer', () => {
    function openMenu(component: UpdatePlayhouseDrawerComponent) {
      component.openMoreActions(new Event('click'), { toggle: () => {} } as never);
      return component.moreActions;
    }

    it('keeps Bring up to date in the ⋯ menu, where it applies no settings', () => {
      const component = drawer();
      component.form.maxPlayroomNodes = 5;
      const emitted = vi.fn();
      component.update.subscribe(emitted);
      const item = openMenu(component).find((entry) => entry.label === 'Bring up to date')!;
      item.command!({});
      expect(emitted).toHaveBeenCalledTimes(1);
      expect(emitted.mock.calls[0][0].slug).toBe(playhouse.Slug);
      expect(emitted.mock.calls[0][0].input.MaxPlayroomNodes).toBe(0);
    });

    it('clears the changes from the ⋯ menu, and has nothing to clear without any', () => {
      const component = drawer();
      expect(openMenu(component).find((entry) => entry.label === 'Clear changes')!.disabled).toBe(
        true,
      );
      component.form.maxPlayroomNodes = 5;
      const item = openMenu(component).find((entry) => entry.label === 'Clear changes')!;
      expect(item.disabled).toBe(false);
      item.command!({});
      expect(component.hasChanges()).toBe(false);
    });

    it('waits for a time chosen from a list, and keeps a different timeout as a choice', () => {
      const component = drawer();
      expect(component.waitOptions().map((choice) => choice.value)).toEqual([
        '5m',
        '10m',
        '20m',
        '30m',
      ]);
      component.form.waitTimeout = '45m';
      expect(component.waitOptions().map((choice) => choice.value)).toContain('45m');
      expect(component.previewInput().WaitTimeout).toBe('45m');
    });
  });

  it('hides unknown unchanged comparisons and compares edited settings in one line', () => {
    const component = drawer();
    expect(component.comparisonFor('updateChannel')).toBe('');
    component.form.updateChannel = 'rapid';
    expect(component.comparisonFor('updateChannel')).toBe('Not reported → rapid');
  });

  it.each([
    ['allowCurrentIP', true, 'Add my current public IP'],
    ['allowIPs', ['198.51.100.0/24'], 'Add IP addresses or ranges'],
    ['removeIPs', ['203.0.113.7'], 'Remove IP addresses or ranges'],
    ['resetAllowlist', true, 'Clear the allowlist first'],
    ['waitTimeout', '30m', 'Wait until it’s ready'],
  ] as const)('counts %s in the summary without a comparison', (field, value, label) => {
    const component = drawer();
    Object.assign(component.form, { [field]: value });
    expect(component.changeCount()).toBe(1);
    expect(component.comparisonFor(field)).toBe('');
    expect(component.actionSummary()).toBe(label);
    expect(component.changes().find((change) => change.field === field)).toMatchObject({
      changed: true,
      comparison: false,
    });
  });

  it('sends nothing for an exposure left unchanged', () => {
    expect(drawer().previewInput().Exposure).toBe('');
  });

  // Credentials belong to Tailscale alone; sending them while switching to
  // nodeport would put them on a command that has no use for them.
  // Blank keeps the current default path; auto is how update clears it.
  it('keeps the default connection path unless one is chosen, and can clear it', () => {
    const component = drawer();
    expect(component.previewInput().DefaultVia).toBe('');
    component.form.defaultVia = 'auto';
    expect(component.hasChanges()).toBe(true);
    expect(component.previewInput().DefaultVia).toBe('auto');
  });

  it('only sends Tailscale credentials when switching to Tailscale', () => {
    const component = drawer();
    component.form.tailscaleOAuthClientID = 'id';
    component.form.tailscaleOAuthClientSecret = 'secret';

    component.form.exposure = 'nodeport';
    expect(component.showsTailscaleCredentials()).toBe(false);
    expect(component.previewInput().TailscaleOAuthClientID).toBe('');
    expect(component.previewInput().TailscaleOAuthClientSecret).toBe('');

    component.form.exposure = 'tailscale';
    expect(component.showsTailscaleCredentials()).toBe(true);
    expect(component.previewInput().TailscaleOAuthClientID).toBe('id');
  });

  it('counts every allowlist edit as a change and drops blank rows', () => {
    const component = drawer();
    component.form.allowIPs = ['', ' '];
    expect(component.hasChanges()).toBe(false);

    component.form.removeIPs = [' 203.0.113.7 '];
    expect(component.hasChanges()).toBe(true);
    expect(component.previewInput().RemoveIPs).toEqual(['203.0.113.7']);
    expect(component.previewInput().AllowIPs).toEqual([]);
  });

  // A GUI run has no terminal, so acloud never offers your IP for a switch to NodePort.
  it('switches on your current IP when switching to NodePort', () => {
    const component = drawer();
    component.onExposureChange('nodeport');
    expect(component.previewInput().AllowCurrentIP).toBe(true);
  });

  // A channel switch is a change on its own; blank keeps the current one.
  it('counts an update channel as a change and trims it', () => {
    const component = drawer();
    component.form.updateChannel = '  ';
    expect(component.hasChanges()).toBe(false);
    component.form.updateChannel = ' rapid ';
    expect(component.hasChanges()).toBe(true);
    expect(component.previewInput().UpdateChannel).toBe('rapid');
  });

  // "Bring up to date" is the input-free update an outdated layout asks for:
  // it must not carry whatever was typed into the form first.
  it('emits a bare update to bring the layout up to date', () => {
    const component = drawer();
    component.form.updateChannel = 'rapid';
    component.form.exposure = 'tailscale';
    component.form.maxPlayroomNodes = 9;

    let emitted: { UpdateChannel?: string; Exposure?: string; MaxPlayroomNodes?: number } | null =
      null;
    component.update.subscribe((event) => (emitted = event.input));
    component.submitBringUpToDate();

    expect(emitted).not.toBeNull();
    expect(emitted!.UpdateChannel).toBe('');
    expect(emitted!.Exposure).toBe('');
    expect(emitted!.MaxPlayroomNodes).toBe(0);
  });

  it('emits the slug, not the short name, for job tracking', () => {
    const component = drawer();
    component.form.maxPlayroomNodes = 4;

    let slug = '';
    component.update.subscribe((event) => (slug = event.slug));
    component.submit();

    expect(slug).toBe('playhouse-e2e-default');
  });
});

describe('describeChanges for a playhouse', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [UpdatePlayhouseDrawerComponent],
      providers: [MessageService],
    }).compileComponents();
  });

  it('does not infer editable settings from a playhouse listing', () => {
    const component = drawer();
    const changes = describeChanges({ ...playhouse, LayoutVersion: 7 }, component.form);
    expect(changes.every((change) => !change.changed)).toBe(true);
    expect(changes.find((change) => change.field === 'layout')?.current).toBe('7');
    expect(
      changes
        .filter((change) => !['layout', 'waitTimeout'].includes(change.field))
        .every((change) => change.current === null),
    ).toBe(true);
  });

  it.each([
    ['exposure', 'tailscale'],
    ['defaultVia', 'auto'],
    ['updateChannel', 'rapid'],
    ['allowCurrentIP', true],
    ['allowIPs', ['198.51.100.0/24']],
    ['removeIPs', ['203.0.113.7']],
    ['resetAllowlist', true],
    ['maxPlayroomNodes', 5],
    ['maxPrivilegedNodes', 3],
    ['waitTimeout', '30m'],
  ] as const)('describes %s as a proposed change', (field, value) => {
    const component = drawer();
    const changes = describeChanges(playhouse, { ...component.form, [field]: value });
    expect(changes.find((change) => change.field === field)).toMatchObject({
      changed: true,
      needsNewSpec: false,
    });
    expect(changes.filter((change) => change.changed)).toHaveLength(1);
  });

  it.each(['tailscaleOAuthClientID', 'tailscaleOAuthClientSecret'] as const)(
    'never displays %s',
    (field) => {
      const component = drawer();
      Object.assign(component.form, { exposure: 'tailscale', [field]: 'private-value' });
      const changes = describeChanges(playhouse, component.form);
      expect(changes.find((change) => change.field === field)).toMatchObject({
        changed: true,
        proposed: 'Replacement supplied',
      });
      expect(JSON.stringify(changes)).not.toContain('private-value');
      component.form.exposure = 'nodeport';
      expect(
        describeChanges(playhouse, component.form).find((change) => change.field === field)
          ?.changed,
      ).toBe(false);
    },
  );

  it('ignores blank list rows, zero capacity and whitespace, and keeps an unreported layout unknown', () => {
    const component = drawer();
    Object.assign(component.form, { updateChannel: '  ', allowIPs: [' ', ''], removeIPs: [''] });
    expect(describeChanges(playhouse, component.form).every((change) => !change.changed)).toBe(
      true,
    );
    expect(
      describeChanges(playhouse, component.form).find((change) => change.field === 'layout')
        ?.current,
    ).toBeNull();
  });

  describe('node pools the update adds', () => {
    function drawerWithPools(pools: NodePoolDetails[] | null) {
      const component = drawer();
      component.nodePools = pools;
      return component;
    }

    function chooseEveryNodeSetting(component: UpdatePlayhouseDrawerComponent) {
      Object.assign(component.form, {
        nodeType: 'general',
        systemNodeType: 'small',
        playroomNodeType: 'medium',
        privilegedNodeType: 'large',
        nodeCount: 3,
      });
    }

    it.each([
      ['pools that are not known yet', null],
      ['a playhouse with every pool', [systemPool, playroomsPool, privilegedPool]],
    ])('shows and sends no node settings for %s', (_name, pools) => {
      const component = drawerWithPools(pools);
      chooseEveryNodeSetting(component);
      expect(component.missingPools()).toEqual([]);
      expect(component.hasChanges()).toBe(false);
      expect(component.previewInput()).toMatchObject({
        NodeType: '',
        SystemNodeType: '',
        PlayroomNodeType: '',
        PrivilegedNodeType: '',
        NodeCount: 0,
      });
    });

    it('sends the type chosen for the one missing pool and describes it', () => {
      const component = drawerWithPools([systemPool, playroomsPool]);
      chooseEveryNodeSetting(component);
      expect(component.previewInput()).toMatchObject({
        NodeType: '',
        SystemNodeType: '',
        PlayroomNodeType: '',
        PrivilegedNodeType: 'large',
        NodeCount: 0,
      });
      expect(component.actionSummary()).toBe('Adds the privileged machine pool (type large)');
      expect(component.changeCount()).toBe(1);
    });

    it('offers the system pool its node count and the general type when several are missing', () => {
      const component = drawerWithPools([playroomsPool]);
      chooseEveryNodeSetting(component);
      expect(component.missingPools()).toEqual(['system', 'privileged']);
      expect(component.previewInput()).toMatchObject({
        NodeType: 'general',
        SystemNodeType: 'small',
        PlayroomNodeType: '',
        PrivilegedNodeType: 'large',
        NodeCount: 3,
      });
      expect(component.actionSummary()).toBe(
        'Adds the system machine pool (type small, 3 machines) · ' +
          'Adds the privileged machine pool (type large) · ' +
          'Adds the missing machine pools (type general)',
      );
    });

    it('leaves a missing pool to acloud when nothing is chosen for it', () => {
      const component = drawerWithPools([systemPool, playroomsPool]);
      expect(component.hasChanges()).toBe(false);
      expect(component.previewInput().PrivilegedNodeType).toBe('');
    });

    it('reads the pools of the opened playhouse and keeps node settings away when it fails', async () => {
      const read = vi.spyOn(wailsApi, 'listPlayhouseNodePools');
      read.mockResolvedValueOnce([systemPool, playroomsPool]);
      const fixture = TestBed.createComponent(UpdatePlayhouseDrawerComponent);
      const component = fixture.componentInstance;
      component.playhouse = playhouse;
      component.visible = true;
      await component.loadNodePools();
      expect(read).toHaveBeenCalledWith('identity-1');
      expect(component.missingPools()).toEqual(['privileged']);

      read.mockRejectedValueOnce(new Error('no pools'));
      await component.loadNodePools();
      expect(component.missingPools()).toEqual([]);
      expect(component.nodePoolsError).toBe('no pools');
    });
  });

  it('offers the update channels acloud reports, with their version and availability', async () => {
    vi.spyOn(wailsApi, 'listUpdateChannels').mockResolvedValue([
      { name: 'rapid', available: false, kubernetesClusterVersion: 'v1.36.0' },
    ]);
    const component = drawer();
    await component.loadUpdateChannels();
    expect(component.updateChannelOptions).toEqual([
      { name: 'rapid', meta: 'v1.36.0 · not available' },
    ]);
    expect(component.updateChannelsError).toBe('');
  });

  // The select is editable, so a failed read still lets the channel be typed.
  it('keeps the channel typeable and says why when the list cannot be read', async () => {
    vi.spyOn(wailsApi, 'listUpdateChannels').mockRejectedValue(new Error('not logged in'));
    const component = drawer();
    await component.loadUpdateChannels();
    expect(component.updateChannelsError).toBe('not logged in');
    expect(component.updateChannelOptions).toEqual([]);
    component.form.updateChannel = 'rapid';
    expect(component.previewInput().UpdateChannel).toBe('rapid');
  });

  // Round 7 moved explanations behind an ⓘ; the flags stay on the review's command only.
  it('has no CLI flag names or permanent hint lines, only tips', async () => {
    vi.spyOn(wailsApi, 'listUpdateChannels').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'listPlayhouseNodePools').mockResolvedValue([systemPool, playroomsPool]);
    const fixture = TestBed.createComponent(UpdatePlayhouseDrawerComponent);
    const component = fixture.componentInstance;
    component.playhouse = playhouse;
    fixture.componentRef.setInput('visible', true);
    component.form.exposure = 'tailscale';
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.debugElement.injector.get(ChangeDetectorRef).markForCheck();
    fixture.detectChanges();

    const dialog = document.body.querySelector('.ph-update-drawer')!;
    const labels = [...dialog.querySelectorAll('label, .ph-update-card-head')].map(
      (label) => label.textContent ?? '',
    );
    expect(labels.join(' ')).toContain('Default connection path');
    expect(labels.join(' ')).toContain('Privileged machine type');
    expect(dialog.textContent).not.toMatch(/--[a-z]/);
    expect(dialog.querySelector('.flag-ref')).toBeNull();
    for (const field of dialog.querySelectorAll<HTMLInputElement>('input[placeholder]'))
      expect(field.placeholder, field.id).toMatch(/^(|e\.g\. .*|\d.*)$/);
    expect(dialog.querySelector('.drawer-subtitle')?.textContent?.trim()).toBe(playhouse.Slug);
    expect(dialog.querySelector('.field-hint:not(.error)')).toBeNull();
    expect(
      dialog.querySelector('button[aria-label="About Default connection path"]'),
    ).not.toBeNull();
    expect(dialog.querySelector('button[aria-label="About IP allowlist"]')).not.toBeNull();
    fixture.destroy();
  });
});
