import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { BehaviorSubject } from 'rxjs';
import {
  dummyClusterDetails,
  dummyClusterVersions,
  dummyNodePools,
  dummyPlayhouses,
} from '../../../../core/dummy/fixtures';
import { PlayhouseJobsService } from '../../../../core/services/playhouse-jobs';
import { PlayroomStateService } from '../../../../core/services/playroom-state';
import { TerminalPlayhouseService } from '../../../../core/services/terminal-playhouse';
import { type ClusterDetails, wailsApi } from '../../../../core/services/wails-api';
import {
  PlayhouseDetailPageComponent,
  describeConfiguredCapacity,
  nodePoolSize,
} from './playhouse-detail';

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

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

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
    expect(root.querySelector('#capacity-heading')?.parentElement?.textContent).toContain(
      'Configured8 cores, 16 GiB',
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
    expect(
      fixture.nativeElement.querySelector('#version-heading')?.parentElement?.textContent,
    ).toContain('NextUp to date');
  });

  it('offers the update and names the reason on a layout 5 playhouse', async () => {
    const layoutFive = dummyPlayhouses['development/product'].find(
      (entry) => entry.Slug === 'playhouse-product-preview',
    )!;
    vi.mocked(wailsApi.listPlayhouses).mockResolvedValue([layoutFive]);
    params.next(convertToParamMap({ identity: layoutFive.Identity }));
    const fixture = await render();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('#version-heading')?.parentElement?.textContent).toContain(
      'Layoutv5',
    );
    const note = root.querySelector('.layout-note')!;
    expect(note.textContent).toContain('Layout update available.');
    expect(note.textContent).toContain('Layout 6 adds the idle reaper');
    expect(note.querySelector('button')?.textContent).toContain('Bring up to date');
  });

  it('shows no layout line when the layout could not be read, and the layout as not reported', async () => {
    vi.mocked(wailsApi.listPlayhouses).mockResolvedValue([
      { ...playhouse, LayoutVersion: null, LayoutStatus: 'unknown', IdleStopSupport: 'unknown' },
    ]);
    const fixture = await render();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('.layout-note')).toBeNull();
    expect(root.querySelector('#version-heading')?.parentElement?.textContent).toContain(
      'LayoutNot reported',
    );
  });

  it('shows an available upgrade and that it installs automatically', async () => {
    vi.mocked(wailsApi.getPlayhouseCluster).mockResolvedValue(dummyClusterDetails(otherPlayhouse));
    params.next(convertToParamMap({ identity: otherPlayhouse.Identity }));
    const fixture = await render();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('#version-heading')?.parentElement?.textContent).toContain(
      'Nextv1.35.0, installs automatically',
    );
  });

  it('says how many playrooms it holds under the name, and leaves the count out when unknown', async () => {
    vi.spyOn(wailsApi, 'listPlayrooms').mockResolvedValue([{ Name: 'a' }, { Name: 'b' }] as never);
    let fixture = await render();
    expect(fixture.nativeElement.querySelector('.page-subline')?.textContent).toBe(
      `${playhouse.Environment} · 2 playrooms`,
    );
    fixture.destroy();
    vi.mocked(wailsApi.listPlayrooms).mockRejectedValue(new Error('unreachable'));
    fixture = await render();
    expect(fixture.nativeElement.querySelector('.page-subline')?.textContent).toBe(
      playhouse.Environment,
    );
  });

  it('shows no upgrade badge when acloud cannot list cluster versions', async () => {
    vi.mocked(wailsApi.getPlayhouseCluster).mockResolvedValue(dummyClusterDetails(otherPlayhouse));
    vi.mocked(wailsApi.listClusterVersions).mockRejectedValue(new Error('unknown command'));
    params.next(convertToParamMap({ identity: otherPlayhouse.Identity }));
    const fixture = await render();
    expect(
      fixture.nativeElement.querySelector('#version-heading')?.parentElement?.textContent,
    ).not.toContain('Next');
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
  });

  it('keeps the summary and node pools when cluster details are unavailable', async () => {
    vi.mocked(wailsApi.getPlayhouseCluster).mockRejectedValue(
      new Error('cluster details require acloud 0.41 or later'),
    );
    const fixture = await render();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('require acloud 0.41');
    expect(root.querySelector('#version-heading')?.parentElement?.textContent).toContain(
      playhouse.Version,
    );
    expect(root.querySelector('#security-heading')?.parentElement?.textContent).toContain(
      'LoggingNot reported',
    );
    expect(root.querySelector('.node-pools')?.textContent).toContain('Scales to zero');
  });

  it('shows the environment and cloud account from the list when cluster details are unavailable', async () => {
    vi.mocked(wailsApi.getPlayhouseCluster).mockRejectedValue(new Error('unavailable'));
    const fixture = await render();
    const overview = fixture.nativeElement.querySelector('#location-heading')?.parentElement;
    expect(overview?.textContent).toContain(`Environment${playhouse.Environment}`);
    expect(overview?.textContent).toContain(`Cloud account${playhouse.CloudAccount}`);
  });

  it('shows an environment an older acloud did not report as not reported', async () => {
    vi.mocked(wailsApi.listPlayhouses).mockResolvedValue([
      { ...playhouse, Environment: '', CloudAccount: '' },
    ]);
    vi.mocked(wailsApi.getPlayhouseCluster).mockRejectedValue(new Error('unavailable'));
    const fixture = await render();
    const overview = fixture.nativeElement.querySelector('#location-heading')?.parentElement;
    expect(overview?.textContent).toContain('EnvironmentNot reported');
    expect(overview?.textContent).toContain('Cloud accountNot reported');
  });

  it('polls just the cluster while transitioning and stops when the status settles', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    vi.mocked(wailsApi.getPlayhouseCluster)
      .mockResolvedValueOnce({ ...cluster, desiredStatus: 'stopping' })
      .mockRejectedValueOnce(new Error('Read interrupted'))
      .mockResolvedValue({ ...cluster, status: 'stopped', desiredStatus: 'stopping' });
    const fixture = await render();
    const root: HTMLElement = fixture.nativeElement;
    const status = root.querySelector('header [role="status"]');
    expect(status?.textContent).toContain('Stopping');

    await vi.advanceTimersByTimeAsync(10000);
    fixture.detectChanges();
    expect(status?.textContent).toContain('Stopping');
    expect(status?.textContent).toContain('Could not refresh the status');
    expect(fixture.componentInstance.clusterFailure()).toBe('');
    expect(fixture.componentInstance.refreshing()).toBe(false);

    await vi.advanceTimersByTimeAsync(10000);
    fixture.detectChanges();
    expect(status?.textContent).toContain('Stopped');
    expect(status?.textContent).not.toContain('Could not refresh');

    await vi.advanceTimersByTimeAsync(20000);
    expect(wailsApi.getPlayhouseCluster).toHaveBeenCalledTimes(3);
    expect(wailsApi.listPlayhouses).toHaveBeenCalledTimes(1);
    expect(wailsApi.listPlayhouseNodePools).toHaveBeenCalledTimes(1);
  });

  it('skips the status poll while hidden and reads once when shown again', async () => {
    let visibility: DocumentVisibilityState = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    vi.mocked(wailsApi.getPlayhouseCluster).mockResolvedValue({
      ...cluster,
      desiredStatus: 'stopping',
    });
    await render();
    expect(wailsApi.getPlayhouseCluster).toHaveBeenCalledTimes(1);

    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(60000);
    expect(wailsApi.getPlayhouseCluster).toHaveBeenCalledTimes(1);

    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(wailsApi.getPlayhouseCluster).toHaveBeenCalledTimes(2);
  });

  it('keeps the last known status when a manual refresh cannot read the cluster', async () => {
    const fixture = await render();
    const root: HTMLElement = fixture.nativeElement;
    const status = root.querySelector('header [role="status"]');
    expect(status?.textContent).toContain('Running');
    expect(status?.textContent).not.toContain('Could not refresh');

    vi.mocked(wailsApi.getPlayhouseCluster).mockRejectedValue(new Error('offline'));
    await fixture.componentInstance.refresh();
    fixture.detectChanges();
    expect(status?.textContent).toContain('Running');
    expect(status?.textContent).toContain('Could not refresh the status');

    vi.mocked(wailsApi.getPlayhouseCluster).mockResolvedValue(cluster);
    await fixture.componentInstance.refresh();
    fixture.detectChanges();
    expect(status?.textContent).not.toContain('Could not refresh');
  });

  it('stops polling when the page is left and discards a pending result', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const starting = { ...cluster, status: 'starting' };
    let finishPoll!: (value: ClusterDetails) => void;
    vi.mocked(wailsApi.getPlayhouseCluster)
      .mockResolvedValueOnce(starting)
      .mockReturnValueOnce(new Promise((resolve) => (finishPoll = resolve)));

    const fixture = await render();
    await vi.advanceTimersByTimeAsync(20000);
    expect(wailsApi.getPlayhouseCluster).toHaveBeenCalledTimes(2);
    fixture.destroy();
    finishPoll(cluster);
    await vi.advanceTimersByTimeAsync(20000);
    expect(wailsApi.getPlayhouseCluster).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.cluster()).toEqual(starting);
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
    expect(root.querySelector('#capacity-heading')?.parentElement?.textContent).toContain(
      '8 cores',
    );
  });

  it('keeps a reported zero and an unknown autoscaling bound distinct', () => {
    const [fixed, auto] = pools;
    expect(nodePoolSize(fixed)).toBe('1');
    expect(nodePoolSize({ ...auto, maxSize: null })).toBe('Min 0 · Max Not reported');
    expect(nodePoolSize({ ...auto, autoScaling: null })).toBe('Not reported');
  });

  describe('header actions', () => {
    function headerButton(root: HTMLElement, label: string): HTMLButtonElement | undefined {
      return [...root.querySelectorAll<HTMLButtonElement>('header button')].find(
        (button) => button.textContent?.trim() === label,
      );
    }

    it('offers Use and Edit next to Refresh, and no update on an up-to-date layout', async () => {
      const fixture = await render();
      const root: HTMLElement = fixture.nativeElement;
      expect(headerButton(root, 'Use this playhouse')).toBeDefined();
      expect(headerButton(root, 'Edit')).toBeDefined();
      expect(root.querySelector('header [aria-label="Refresh"]')).not.toBeNull();
      expect(root.querySelector('.layout-note')).toBeNull();
    });

    it('chooses this playhouse and opens its playrooms with Use', async () => {
      const choose = vi
        .spyOn(TestBed.inject(TerminalPlayhouseService), 'choose')
        .mockResolvedValue();
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const fixture = await render();
      headerButton(fixture.nativeElement, 'Use this playhouse')!.click();
      expect(choose).toHaveBeenCalledWith(playhouse.Slug);
      expect(navigate).toHaveBeenCalledWith(['/rooms']);
    });

    it('opens the edit drawer for this playhouse with Edit', async () => {
      const fixture = await render();
      headerButton(fixture.nativeElement, 'Edit')!.click();
      expect(fixture.componentInstance.showUpdate()).toBe(true);
      expect(fixture.componentInstance.updateTarget()?.Identity).toBe(playhouse.Identity);
    });

    it('offers Bring up to date only on an outdated layout and opens the same drawer', async () => {
      vi.mocked(wailsApi.getPlayhouseCluster).mockResolvedValue(
        dummyClusterDetails(otherPlayhouse),
      );
      params.next(convertToParamMap({ identity: otherPlayhouse.Identity }));
      const fixture = await render();
      const button = fixture.nativeElement.querySelector(
        '.layout-note button',
      ) as HTMLButtonElement;
      expect(button.textContent).toContain('Bring up to date');
      button!.click();
      expect(fixture.componentInstance.showUpdate()).toBe(true);
      expect(fixture.componentInstance.updateTarget()?.Slug).toBe(otherPlayhouse.Slug);
    });

    it('starts the update through the jobs service', async () => {
      const update = vi
        .spyOn(TestBed.inject(PlayhouseJobsService), 'update')
        .mockImplementation(() => {});
      const fixture = await render();
      fixture.componentInstance.onUpdate({
        slug: playhouse.Slug,
        input: { UpdateChannel: 'rapid' },
      });
      expect(update).toHaveBeenCalledWith(playhouse.Slug, { UpdateChannel: 'rapid' });
    });

    it('reads the playhouse again when its update finishes', async () => {
      vi.spyOn(wailsApi, 'updatePlayhouse').mockResolvedValue();
      const fixture = await render();
      expect(wailsApi.listPlayhouses).toHaveBeenCalledTimes(1);
      TestBed.inject(PlayhouseJobsService).update(playhouse.Slug, {});
      await vi.waitFor(() => expect(wailsApi.listPlayhouses).toHaveBeenCalledTimes(2));
      fixture.detectChanges();
    });

    it('hides the actions and says Updating while this playhouse is being updated', async () => {
      params.next(convertToParamMap({ identity: otherPlayhouse.Identity }));
      const jobs = TestBed.inject(PlayhouseJobsService);
      vi.spyOn(jobs, 'isConverging').mockImplementation((slug) => slug === otherPlayhouse.Slug);
      const fixture = await render();
      const root: HTMLElement = fixture.nativeElement;
      expect(headerButton(root, 'Use this playhouse')).toBeUndefined();
      expect(headerButton(root, 'Edit')).toBeUndefined();
      expect(root.querySelector('.layout-note')).toBeNull();
      expect(root.querySelector('header .updating')?.textContent).toContain('Updating');
      expect(root.querySelector('header [aria-label="Refresh"]')).not.toBeNull();
    });

    it('does not offer Bring up to date while an unfinished create can be resumed', async () => {
      params.next(convertToParamMap({ identity: otherPlayhouse.Identity }));
      vi.spyOn(TestBed.inject(PlayhouseJobsService), 'canResume').mockReturnValue(true);
      const fixture = await render();
      expect(fixture.nativeElement.querySelector('.layout-note button')).toBeNull();
      expect(headerButton(fixture.nativeElement, 'Edit')).toBeDefined();
    });

    it('shows no actions when the playhouse is unavailable', async () => {
      vi.mocked(wailsApi.listPlayhouses).mockResolvedValue([otherPlayhouse]);
      const fixture = await render();
      expect(headerButton(fixture.nativeElement, 'Use this playhouse')).toBeUndefined();
      expect(headerButton(fixture.nativeElement, 'Edit')).toBeUndefined();
    });
  });

  it('says the configured capacity without inventing what was not reported', () => {
    expect(describeConfiguredCapacity(8, 16384)).toBe('8 cores, 16 GiB');
    expect(describeConfiguredCapacity(1, 1536)).toBe('1 core, 1536 MiB');
    expect(describeConfiguredCapacity(null, 4096)).toBe('CPU not reported, 4 GiB');
    expect(describeConfiguredCapacity(2, undefined)).toBe('2 cores, memory not reported');
    expect(describeConfiguredCapacity(null, null)).toBe('Not reported');
  });
});
