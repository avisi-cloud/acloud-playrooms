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
});
