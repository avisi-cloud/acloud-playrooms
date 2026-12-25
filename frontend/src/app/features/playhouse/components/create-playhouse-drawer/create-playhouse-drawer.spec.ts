import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { PLAYHOUSE_EXPOSURES } from '../../../../shared/data';
import { wailsApi } from '../../../../core/services/wails-api';
import { CreatePlayhouseDrawerComponent } from './create-playhouse-drawer';

describe('Create playhouse drawer', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CreatePlayhouseDrawerComponent],
      providers: [MessageService],
    }).compileComponents();
  });

  it('describes the chosen exposure with the same words as the Edit playhouse drawer', () => {
    const component = TestBed.createComponent(CreatePlayhouseDrawerComponent).componentInstance;
    for (const exposure of PLAYHOUSE_EXPOSURES) {
      component.form.exposure = exposure.id;
      expect(component.selectedExposureHint(), exposure.id).toBe(exposure.hint);
    }
  });

  // --yes skips acloud's own offer, so a NodePort playhouse would otherwise lock you out.
  it('switches on your current IP when NodePort is chosen', () => {
    const component = TestBed.createComponent(CreatePlayhouseDrawerComponent).componentInstance;
    expect(component.form.allowCurrentIP).toBe(false);
    component.onExposureChange('nodeport');
    expect(component.toInput().AllowCurrentIP).toBe(true);
  });

  // Blank omits --default-via, so acloud's own default (each room's exposure) applies.
  it('leaves the default connection path to acloud until one is chosen', () => {
    const component = TestBed.createComponent(CreatePlayhouseDrawerComponent).componentInstance;
    expect(component.toInput().DefaultVia).toBe('');
    component.form.defaultVia = 'nodeport';
    expect(component.toInput().DefaultVia).toBe('nodeport');
    expect(component.selectedDefaultViaLabel()).toBe('NodePort');
  });

  it('sends the allowlist entries without blank rows', () => {
    const component = TestBed.createComponent(CreatePlayhouseDrawerComponent).componentInstance;
    component.form.allowIPs = [' 198.51.100.0/24 ', ''];
    expect(component.toInput().AllowIPs).toEqual(['198.51.100.0/24']);
    expect(component.allowlistSummary()).toBe('198.51.100.0/24');
  });

  it('offers the update channels and versions acloud reports', async () => {
    vi.spyOn(wailsApi, 'listUpdateChannels').mockResolvedValue([
      { name: 'regular', available: true, kubernetesClusterVersion: 'v1.34.1' },
    ]);
    vi.spyOn(wailsApi, 'listClusterVersions').mockResolvedValue([{ version: 'v1.34.1' }]);
    const component = TestBed.createComponent(CreatePlayhouseDrawerComponent).componentInstance;
    await component.loadUpdateChannels();
    await component.loadClusterVersions();
    expect(component.updateChannelOptions).toEqual([
      { name: 'regular', meta: 'v1.34.1 · available' },
    ]);
    expect(component.clusterVersions).toEqual([{ version: 'v1.34.1' }]);
    expect(component.updateChannelsError).toBe('');
    expect(component.clusterVersionsError).toBe('');
  });

  // The selects are editable, so a failed read still lets the value be typed.
  it('keeps the fields usable and says why when the lists cannot be read', async () => {
    vi.spyOn(wailsApi, 'listUpdateChannels').mockRejectedValue(new Error('not logged in'));
    vi.spyOn(wailsApi, 'listClusterVersions').mockRejectedValue(new Error('offline'));
    const component = TestBed.createComponent(CreatePlayhouseDrawerComponent).componentInstance;
    await component.loadUpdateChannels();
    await component.loadClusterVersions();
    expect(component.updateChannelsError).toBe('not logged in');
    expect(component.clusterVersionsError).toBe('offline');
    expect(component.updateChannelOptions).toEqual([]);
    expect(component.clusterVersions).toEqual([]);
    component.form.name = 'demo';
    component.form.cloudAccount = 'identity-1';
    component.form.tailscaleOAuthClientID = 'id';
    component.form.tailscaleOAuthClientSecret = 'secret';
    component.form.updateChannel = 'rapid';
    expect(component.toInput().UpdateChannel).toBe('rapid');
    component.chooseVersionMode('pinned');
    component.onVersionChange('v1.99.0');
    expect(component.toInput()).toMatchObject({ Version: 'v1.99.0', UpdateChannel: '' });
    expect(component.canCreate()).toBe(true);
  });

  it('sends the channel or the version, never both, and keeps each while the other is chosen', () => {
    const component = TestBed.createComponent(CreatePlayhouseDrawerComponent).componentInstance;
    expect(component.toInput()).toMatchObject({ Version: '', UpdateChannel: 'regular' });
    component.chooseVersionMode('pinned');
    // Nothing picked yet: the channel still decides, so Create never sends neither.
    expect(component.toInput()).toMatchObject({ Version: '', UpdateChannel: 'regular' });
    component.onVersionChange('v1.34.1');
    expect(component.toInput()).toMatchObject({ Version: 'v1.34.1', UpdateChannel: '' });
    component.chooseVersionMode('channel');
    expect(component.toInput()).toMatchObject({ Version: '', UpdateChannel: 'regular' });
    expect(component.form.version).toBe('v1.34.1');
    component.chooseVersionMode('pinned');
    component.onVersionChange(null);
    expect(component.toInput()).toMatchObject({ Version: '', UpdateChannel: 'regular' });
  });

  // Same choices, same command: the defaults of Easy are the old defaults.
  it('sends the defaults of the old form when nothing advanced is touched', () => {
    const component = TestBed.createComponent(CreatePlayhouseDrawerComponent).componentInstance;
    component.form.name = 'demo';
    expect(component.toInput()).toEqual({
      Name: 'demo',
      CloudAccount: '',
      Region: '',
      Environment: '',
      Version: '',
      UpdateChannel: 'regular',
      MaintenanceScheduleIdentity: '',
      NodeType: '',
      SystemNodeType: '',
      PlayroomNodeType: '',
      PrivilegedNodeType: '',
      NodeCount: 1,
      MaxPlayroomNodes: 3,
      MaxPrivilegedNodes: 0,
      Exposure: 'tailscale',
      DefaultVia: '',
      AllowIPs: [],
      AllowCurrentIP: false,
      TailscaleOAuthClientID: '',
      TailscaleOAuthClientSecret: '',
      WaitTimeout: '20m',
      NoDefault: false,
    });
  });

  it('warns that NodePort playrooms cannot be reached without your IP address', () => {
    const component = TestBed.createComponent(CreatePlayhouseDrawerComponent).componentInstance;
    expect(component.nodePortWarning()).toBe('');
    component.onExposureChange('nodeport');
    expect(component.nodePortWarning()).toBe('');
    component.form.allowCurrentIP = false;
    expect(component.nodePortWarning()).toContain('cannot reach these playrooms');
    component.form.allowIPs = ['198.51.100.0/24'];
    expect(component.nodePortWarning()).toBe('');
    component.form.allowIPs = ['  ', ''];
    expect(component.nodePortWarning()).not.toBe('');
  });

  it('steps the most playroom machines and never below one', () => {
    const component = TestBed.createComponent(CreatePlayhouseDrawerComponent).componentInstance;
    component.stepMaxPlayroomNodes(1);
    expect(component.form.maxPlayroomNodes).toBe(4);
    component.form.maxPlayroomNodes = 1;
    component.stepMaxPlayroomNodes(-1);
    expect(component.form.maxPlayroomNodes).toBe(1);
  });

  it('counts the settings Advanced changes from the defaults, per tab', () => {
    const component = TestBed.createComponent(CreatePlayhouseDrawerComponent).componentInstance;
    expect(component.changedSettings()).toEqual([]);
    expect(component.stepTabs().some((tab) => tab.changed)).toBe(false);
    component.form.region = 'eu-west-1';
    component.form.allowIPs = ['198.51.100.0/24', ''];
    component.form.nodeType = 'standard-2';
    component.form.updateChannel = 'rapid';
    expect(component.changedSettings().map((setting) => setting.label)).toEqual([
      'IP allowlist',
      'Region',
      'Update channel',
      'Machine types',
    ]);
    expect(component.stepTabs().map((tab) => [tab.key, !!tab.changed])).toEqual([
      ['connection', true],
      ['placement', true],
      ['capacity', true],
      ['review', false],
    ]);
  });

  describe('modes and tabs', () => {
    async function openDrawer() {
      vi.spyOn(wailsApi, 'listCloudAccounts').mockResolvedValue([]);
      vi.spyOn(wailsApi, 'listEnvironments').mockResolvedValue([]);
      vi.spyOn(wailsApi, 'listUpdateChannels').mockResolvedValue([]);
      vi.spyOn(wailsApi, 'listClusterVersions').mockResolvedValue([]);
      const fixture = TestBed.createComponent(CreatePlayhouseDrawerComponent);
      fixture.componentRef.setInput('visible', true);
      fixture.detectChanges();
      await fixture.whenStable();
      return fixture;
    }

    // The old name field read like a typed value, and an empty name locked the step list.
    it('lets you click through every tab with an empty name, and Create then says what is missing', () => {
      const component = TestBed.createComponent(CreatePlayhouseDrawerComponent).componentInstance;
      expect(component.nameError()).toBe('Playhouse name is required.');
      component.goStep(2);
      expect(component.stepKey()).toBe('capacity');
      component.next();
      expect(component.stepKey()).toBe('review');
      expect(component.canCreate()).toBe(false);
      expect(component.createBlockers()[0]).toEqual({
        step: 'connection',
        stepLabel: 'Connection',
        message: 'Tailscale OAuth client ID is required for the tailscale exposure.',
      });
      component.goToStep('placement');
      expect(component.stepKey()).toBe('placement');
    });

    it('can create from Easy alone once the name, the account and the credentials are given', () => {
      const component = TestBed.createComponent(CreatePlayhouseDrawerComponent).componentInstance;
      const created = vi.fn();
      component.create.subscribe(created);
      component.form.name = 'demo';
      component.form.cloudAccount = 'identity-1';
      component.form.tailscaleOAuthClientID = 'id';
      component.form.tailscaleOAuthClientSecret = 'secret';
      expect(component.mode).toBe('easy');
      expect(component.canCreate()).toBe(true);
      component.submit();
      expect(created).toHaveBeenCalledWith(expect.objectContaining({ slug: 'playhouse-demo' }));
    });

    it('needs no Tailscale credentials for the other ways of reaching playrooms', () => {
      const component = TestBed.createComponent(CreatePlayhouseDrawerComponent).componentInstance;
      component.form.name = 'demo';
      component.form.cloudAccount = 'identity-1';
      component.onExposureChange('portforward');
      expect(component.canCreate()).toBe(true);
    });

    it('lists what blocks Create in tab order, each with its tab, and no tab ever blocks', () => {
      const component = TestBed.createComponent(CreatePlayhouseDrawerComponent).componentInstance;
      component.form.name = 'demo';
      component.form.nodeCount = 0;
      const blockers = component.createBlockers().map((blocker) => blocker.step);
      expect(blockers).toEqual(['connection', 'placement', 'capacity']);
      component.form.tailscaleOAuthClientID = 'id';
      component.form.tailscaleOAuthClientSecret = 'secret';
      component.form.cloudAccount = 'identity-1';
      component.form.nodeCount = 1;
      expect(component.canCreate()).toBe(true);
    });

    it('opens Advanced on Review from the last line of Easy, with the same form', () => {
      const component = TestBed.createComponent(CreatePlayhouseDrawerComponent).componentInstance;
      component.form.name = 'demo';
      component.showSettingsOutsideEasy();
      expect(component.mode).toBe('advanced');
      expect(component.stepKey()).toBe('review');
      component.switchToEasyMode();
      expect(component.form.name).toBe('demo');
    });

    it('has no CLI flag names or hint lines, only tips, a fixed prefix and example placeholders', async () => {
      const fixture = await openDrawer();
      const component = fixture.componentInstance;
      const changeDetector = fixture.debugElement.injector.get(ChangeDetectorRef);
      const text = () => document.body.textContent ?? '';
      const input = () =>
        document.body.querySelector<HTMLInputElement>('#create-playhouse-drawer-name')!;

      expect(input().placeholder).toBe('e.g. demo');
      expect(input().value).toBe('');
      expect(document.body.querySelector('.name-prefix')?.textContent).toBe('playhouse-');
      expect(
        document.body.querySelector('button[aria-label="About Playhouse name"]'),
      ).not.toBeNull();

      const looksAtEveryScreen = () => {
        changeDetector.markForCheck();
        fixture.detectChanges();
        expect(document.body.querySelector('.flag-ref')).toBeNull();
        // A placeholder is an example or a plain "chosen for you", never an explanation.
        for (const field of document.body.querySelectorAll<HTMLInputElement>('input[placeholder]'))
          expect(field.placeholder, field.id).toMatch(
            /^(|e\.g\. .*|\d.*|Choose a cloud account|Chosen for you|Its own schedule|Provider default)$/,
          );
        expect(text()).not.toMatch(/--[a-z]/);
        expect(document.body.querySelector('.field-hint:not(.error):not(.warn)')).toBeNull();
      };
      looksAtEveryScreen();
      component.switchToAdvancedMode();
      for (const step of component.stepKeys.keys()) {
        component.goStep(step);
        looksAtEveryScreen();
      }
      fixture.destroy();
    });
  });
});
