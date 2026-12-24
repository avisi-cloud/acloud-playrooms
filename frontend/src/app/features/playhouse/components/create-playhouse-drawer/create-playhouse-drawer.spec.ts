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
    component.form.updateChannel = 'rapid';
    component.form.advancedPlacement = true;
    expect(component.toInput().UpdateChannel).toBe('rapid');
  });

  it('swaps the channel for a pinned version and back when it is cleared', () => {
    const component = TestBed.createComponent(CreatePlayhouseDrawerComponent).componentInstance;
    component.form.advancedPlacement = true;
    component.onVersionChange('v1.34.1');
    expect(component.toInput()).toMatchObject({ Version: 'v1.34.1', UpdateChannel: '' });
    expect(component.versionError()).toBe('');
    component.onVersionChange(null);
    expect(component.toInput()).toMatchObject({ Version: '', UpdateChannel: 'regular' });
  });

  describe('steps and texts', () => {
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
    it('lets you click through every step with an empty name, and Create then says what is missing', () => {
      const component = TestBed.createComponent(CreatePlayhouseDrawerComponent).componentInstance;
      expect(component.nameError()).toBe('Playhouse name is required.');
      component.goStep(3);
      expect(component.stepKey()).toBe('capacity');
      component.next();
      expect(component.stepKey()).toBe('review');
      expect(component.canCreate()).toBe(false);
      expect(component.createBlockers()[0]).toEqual({
        step: 'basics',
        stepLabel: 'Basics',
        message: 'Playhouse name is required.',
      });
      component.goToStep('basics');
      expect(component.stepKey()).toBe('basics');
    });

    // A tick on a step that still has a problem told you it was finished.
    it('warns on a visited step that needs fixing, ticks one that is fine, and leaves unvisited ones alone', () => {
      const component = TestBed.createComponent(CreatePlayhouseDrawerComponent).componentInstance;
      const marks = () =>
        Object.fromEntries(component.stepStates().map((s) => [s.key, [s.done, s.attention]]));
      expect(marks()['basics']).toEqual([false, false]);

      component.goStep(1);
      component.goStep(4);
      expect(marks()).toEqual({
        basics: [false, true],
        tailscale: [false, true],
        placement: [false, false],
        capacity: [false, false],
        review: [false, false],
      });

      component.form.name = 'demo';
      component.form.exposure = 'nodeport';
      expect(marks()['basics']).toEqual([true, false]);
      expect(marks()['tailscale']).toEqual([true, false]);
    });

    it('lists what blocks Create in step order, each with its step', () => {
      const component = TestBed.createComponent(CreatePlayhouseDrawerComponent).componentInstance;
      component.form.name = 'demo';
      component.form.nodeCount = 0;
      const blockers = component.createBlockers().map((blocker) => blocker.step);
      expect(blockers).toEqual(['tailscale', 'placement', 'capacity']);
      component.form.tailscaleOAuthClientID = 'id';
      component.form.tailscaleOAuthClientSecret = 'secret';
      component.form.cloudAccount = 'identity-1';
      component.form.nodeCount = 1;
      expect(component.canCreate()).toBe(true);
    });

    it('has no CLI flag names, subtitle or hint lines, only tips and a placeholder name', async () => {
      const fixture = await openDrawer();
      const component = fixture.componentInstance;
      const changeDetector = fixture.debugElement.injector.get(ChangeDetectorRef);
      const text = () => document.body.textContent ?? '';
      const input = () =>
        document.body.querySelector<HTMLInputElement>('#create-playhouse-drawer-name')!;

      expect(text()).not.toContain('Guided wrapper');
      expect(text()).not.toContain('creates or resumes');
      expect(input().placeholder).toBe('e.g. demo');
      expect(input().value).toBe('');
      expect(
        document.body.querySelector('button[aria-label="About Playhouse name"]'),
      ).not.toBeNull();

      component.form.advancedPlacement = true;
      component.form.advancedCapacity = true;
      for (const step of component.steps.keys()) {
        component.goStep(step);
        changeDetector.markForCheck();
        fixture.detectChanges();
        expect(document.body.querySelector('.flag-ref')).toBeNull();
        // A placeholder is an example, not an explanation: that goes behind the ⓘ.
        for (const field of document.body.querySelectorAll<HTMLInputElement>('input[placeholder]'))
          expect(field.placeholder, field.id).toMatch(/^(|e\.g\. .*|\d.*)$/);
        expect(text()).not.toMatch(/--[a-z]/);
        expect(document.body.querySelector('.field-hint:not(.error)')).toBeNull();
      }
      fixture.destroy();
    });
  });
});
