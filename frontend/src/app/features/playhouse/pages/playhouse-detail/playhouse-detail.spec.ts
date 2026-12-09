import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { BehaviorSubject } from 'rxjs';
import {
  dummyClusterDetails,
  dummyClusterVersions,
  dummyNodePools,
  dummyPlayhouses,
} from '../../../../core/dummy/fixtures';
import { PlayroomStateService } from '../../../../core/services/playroom-state';
import { type ClusterDetails, wailsApi } from '../../../../core/services/wails-api';
import { PlayhouseDetailPageComponent, nodePoolSize } from './playhouse-detail';

describe('Playhouse details', () => {
  const [playhouse, otherPlayhouse] = dummyPlayhouses['development/platform'];
  const cluster = dummyClusterDetails(playhouse);
  const pools = dummyNodePools[playhouse.Identity];
  const params = new BehaviorSubject(convertToParamMap({ identity: playhouse.Identity }));

  beforeEach(async () => {
    params.next(convertToParamMap({ identity: playhouse.Identity }));
    vi.spyOn(wailsApi, 'listPlayhouses').mockResolvedValue([playhouse, otherPlayhouse]);
    vi.spyOn(wailsApi, 'getPlayhouseCluster').mockResolvedValue(cluster);
    vi.spyOn(wailsApi, 'listPlayhouseNodePools').mockResolvedValue(pools);
    vi.spyOn(wailsApi, 'listClusterVersions').mockResolvedValue(dummyClusterVersions);
    await TestBed.configureTestingModule({
      imports: [PlayhouseDetailPageComponent],
      providers: [
        MessageService,
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: params } },
      ],
    }).compileComponents();
  });

  afterEach(() => vi.restoreAllMocks());

  async function render() {
    const fixture = TestBed.createComponent(PlayhouseDetailPageComponent);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.loading()).toBe(false));
    fixture.detectChanges();
    return fixture;
  }

  it('shows configured capacity, reported false settings and scale-to-zero', async () => {
    const fixture = await render();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('#overview-heading')?.parentElement?.textContent).toContain(
      '8 cores',
    );
    expect(root.querySelector('#overview-heading')?.parentElement?.textContent).toContain(
      '16384 MiB',
    );
    expect(root.querySelector('#security-heading')?.parentElement?.textContent).toContain(
      'LoggingOff',
    );
    expect(root.querySelector('.node-pools')?.textContent).toContain('0–4');
    expect(root.querySelector('.node-pools')?.textContent).toContain('Scales to zero');
    expect(root.querySelector('.node-pools')?.textContent).toContain('Volume sizeNot reported');
  });

  it('shows the playhouse is up to date when its channel points at the running version', async () => {
    const fixture = await render();
    const badge = fixture.nativeElement.querySelector('.upgrade-badge');
    expect(badge?.textContent?.trim()).toBe('Up to date');
    expect(fixture.nativeElement.querySelector('.upgrade-hint')).toBeNull();
  });

  it('shows an available upgrade and that it installs automatically', async () => {
    vi.mocked(wailsApi.getPlayhouseCluster).mockResolvedValue(dummyClusterDetails(otherPlayhouse));
    params.next(convertToParamMap({ identity: otherPlayhouse.Identity }));
    const fixture = await render();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('.upgrade-badge')?.textContent?.trim()).toBe('AME v1.35.0 available');
    expect(root.querySelector('.upgrade-hint')?.textContent).toContain('installs automatically');
  });

  it('shows no upgrade badge when acloud cannot list cluster versions', async () => {
    vi.mocked(wailsApi.getPlayhouseCluster).mockResolvedValue(dummyClusterDetails(otherPlayhouse));
    vi.mocked(wailsApi.listClusterVersions).mockRejectedValue(new Error('unknown command'));
    params.next(convertToParamMap({ identity: otherPlayhouse.Identity }));
    const fixture = await render();
    expect(fixture.nativeElement.querySelector('.upgrade-badge')).toBeNull();
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
  });

  it('keeps the summary and node pools when cluster details are unavailable', async () => {
    vi.mocked(wailsApi.getPlayhouseCluster).mockRejectedValue(
      new Error('cluster details require acloud 0.41 or later'),
    );
    const fixture = await render();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('require acloud 0.41');
    expect(root.querySelector('#overview-heading')?.parentElement?.textContent).toContain(
      playhouse.Version,
    );
    expect(root.querySelector('#security-heading')?.parentElement?.textContent).toContain(
      'LoggingNot reported',
    );
    expect(root.querySelector('.node-pools')?.textContent).toContain('Scales to zero');
  });

  it('checks the current scope before reading details and rejects stale results', async () => {
    let resolveStaleCluster!: (value: ClusterDetails) => void;
    const staleCluster = new Promise<ClusterDetails>((resolve) => {
      resolveStaleCluster = resolve;
    });
    vi.mocked(wailsApi.getPlayhouseCluster).mockReturnValueOnce(staleCluster);
    const fixture = TestBed.createComponent(PlayhouseDetailPageComponent);
    fixture.detectChanges();
    await vi.waitFor(() =>
      expect(wailsApi.getPlayhouseCluster).toHaveBeenCalledWith(playhouse.Identity),
    );

    vi.mocked(wailsApi.listPlayhouses).mockResolvedValue([otherPlayhouse]);
    TestBed.inject(PlayroomStateService).noteScopeChange();
    fixture.detectChanges();
    resolveStaleCluster(cluster);
    await vi.waitFor(() => expect(fixture.componentInstance.loading()).toBe(false));
    fixture.detectChanges();

    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('Playhouse unavailable');
    expect(root.textContent).not.toContain('8 cores');
    expect(wailsApi.getPlayhouseCluster).toHaveBeenCalledTimes(1);
    expect(wailsApi.listPlayhouseNodePools).toHaveBeenCalledTimes(1);
  });

  it('distinguishes an empty pool list from a failed read', async () => {
    vi.mocked(wailsApi.listPlayhouseNodePools).mockResolvedValueOnce([]);
    const fixture = await render();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('.node-pools')?.textContent).toContain('No node pools');

    vi.mocked(wailsApi.listPlayhouseNodePools).mockRejectedValueOnce(
      new Error('node pool details require acloud 0.41 or later'),
    );
    await fixture.componentInstance.refresh();
    fixture.detectChanges();
    expect(root.querySelector('.node-pools')?.textContent).toContain('Not reported');
    expect(root.querySelector('.node-pools [role="alert"]')?.textContent).toContain(
      'require acloud 0.41',
    );
    expect(root.querySelector('#overview-heading')?.parentElement?.textContent).toContain(
      '8 cores',
    );
  });

  it('keeps a reported zero and an unknown autoscaling bound distinct', () => {
    const [fixed, auto] = pools;
    expect(nodePoolSize(fixed)).toBe('1');
    expect(nodePoolSize({ ...auto, maxSize: null })).toBe('Min 0 · Max Not reported');
    expect(nodePoolSize({ ...auto, autoScaling: null })).toBe('Not reported');
  });
});
