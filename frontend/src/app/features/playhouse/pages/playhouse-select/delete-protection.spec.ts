import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { dummyClusterDetails, dummyPlayhouses } from '../../../../core/dummy/fixtures';
import { PlayhouseJobsService } from '../../../../core/services/playhouse-jobs';
import { PlayroomStateService } from '../../../../core/services/playroom-state';
import { type ClusterDetails, wailsApi } from '../../../../core/services/wails-api';
import { PlayhouseSelectPageComponent } from './playhouse-select';

describe('Playhouse delete protection', () => {
  const [protectedPlayhouse, unprotectedPlayhouse, unknownPlayhouse] =
    dummyPlayhouses['development/platform'];
  const protectedCluster = dummyClusterDetails(protectedPlayhouse);

  beforeEach(() => {
    vi.spyOn(wailsApi, 'listPlayhouses').mockResolvedValue([protectedPlayhouse]);
    vi.spyOn(wailsApi, 'getPlayhouseCluster').mockResolvedValue(protectedCluster);
    vi.spyOn(wailsApi, 'listClusterVersions').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'listPlayrooms').mockResolvedValue([]);
    TestBed.configureTestingModule({
      imports: [PlayhouseSelectPageComponent],
      providers: [MessageService, provideRouter([])],
    });
  });

  afterEach(() => vi.restoreAllMocks());

  async function render() {
    const fixture = TestBed.createComponent(PlayhouseSelectPageComponent);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.loading()).toBe(false));
    fixture.detectChanges();
    return fixture;
  }

  /** Opens the row's ⋯ menu like a click does and returns its Delete item. */
  function deleteItem(fixture: ComponentFixture<PlayhouseSelectPageComponent>, slug: string) {
    const more = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      `button[aria-label="More actions for playhouse ${slug}"]`,
    )!;
    more.click();
    fixture.detectChanges();
    return fixture.componentInstance.menuItems().find((item) => item.label === 'Delete playhouse')!;
  }

  function pendingClusterRead() {
    let resolve!: (cluster: ClusterDetails) => void;
    const promise = new Promise<ClusterDetails>((complete) => {
      resolve = complete;
    });
    return { promise, resolve };
  }

  it('disables only reported protection and keeps failed or missing reads quiet', async () => {
    const failedPlayhouse = { ...unknownPlayhouse, Identity: 'failed', Slug: 'failed-read' };
    const missingIdentity = { ...unknownPlayhouse, Identity: '', Slug: 'missing-identity' };
    const playhouses = [
      protectedPlayhouse,
      unprotectedPlayhouse,
      unknownPlayhouse,
      failedPlayhouse,
      missingIdentity,
    ];
    vi.mocked(wailsApi.listPlayhouses).mockResolvedValue(playhouses);
    const readCluster = vi.mocked(wailsApi.getPlayhouseCluster).mockImplementation(async (id) => {
      if (id === failedPlayhouse.Identity) throw new Error('cluster read failed');
      return dummyClusterDetails(playhouses.find((playhouse) => playhouse.Identity === id)!);
    });
    const fixture = await render();

    expect(deleteItem(fixture, protectedPlayhouse.Slug).disabled).toBe(true);
    expect(fixture.componentInstance.menuTargetProtected()).toBe(true);
    for (const playhouse of playhouses.slice(1)) {
      expect(deleteItem(fixture, playhouse.Slug).disabled).toBe(false);
      expect(fixture.componentInstance.menuTargetProtected()).toBe(false);
    }
    expect(readCluster).toHaveBeenCalledTimes(4);
    expect(readCluster).not.toHaveBeenCalledWith('');
    expect(fixture.componentInstance.failure()).toBeNull();
  });

  it('allows the table to render and closes an open delete dialog when protection arrives', async () => {
    const clusterRead = pendingClusterRead();
    vi.mocked(wailsApi.getPlayhouseCluster).mockReturnValue(clusterRead.promise);
    vi.spyOn(wailsApi, 'previewDeletePlayhouse').mockResolvedValue([
      'acloud',
      'playhouse',
      'delete',
    ]);
    const deleteJob = vi.spyOn(TestBed.inject(PlayhouseJobsService), 'delete');
    const fixture = await render();
    const page = fixture.componentInstance;
    const control = deleteItem(fixture, protectedPlayhouse.Slug);

    expect(control.disabled).toBe(false);
    control.command!({ originalEvent: new MouseEvent('click'), item: control });
    expect(page.showDelete).toBe(true);
    clusterRead.resolve(protectedCluster);
    await vi.waitFor(() => expect(page.showDelete).toBe(false));
    fixture.detectChanges();

    expect(deleteItem(fixture, protectedPlayhouse.Slug).disabled).toBe(true);
    page.askDelete(protectedPlayhouse, new MouseEvent('click'));
    expect(page.showDelete).toBe(false);
    page.confirmDelete();
    expect(deleteJob).not.toHaveBeenCalled();
  });

  it('caches reads during background reloads and replaces a pending read on Refresh', async () => {
    const staleRead = pendingClusterRead();
    const readCluster = vi
      .mocked(wailsApi.getPlayhouseCluster)
      .mockReturnValueOnce(staleRead.promise);
    const fixture = await render();
    const page = fixture.componentInstance;

    await page.refreshPlayhouses(true);
    expect(readCluster).toHaveBeenCalledTimes(1);
    await page.refreshPlayhouses();
    await vi.waitFor(() => expect(readCluster).toHaveBeenCalledTimes(2));
    staleRead.resolve({ ...protectedCluster, deleteProtection: false });
    await fixture.whenStable();

    expect(page.facts.isDeleteProtected(protectedPlayhouse)).toBe(true);

    readCluster.mockRejectedValueOnce(new Error('cluster read failed'));
    await page.refreshPlayhouses();
    await fixture.whenStable();
    expect(page.facts.isDeleteProtected(protectedPlayhouse)).toBe(false);
  });

  it('clears cached protection on a scope change', async () => {
    const fixture = await render();
    const page = fixture.componentInstance;
    expect(page.facts.isDeleteProtected(protectedPlayhouse)).toBe(true);
    const nextRead = pendingClusterRead();
    const readCluster = vi
      .mocked(wailsApi.getPlayhouseCluster)
      .mockReturnValueOnce(nextRead.promise);

    TestBed.inject(PlayroomStateService).noteScopeChange();
    fixture.detectChanges();
    await vi.waitFor(() => expect(readCluster).toHaveBeenCalledTimes(2));
    expect(page.facts.isDeleteProtected(protectedPlayhouse)).toBe(false);
    nextRead.resolve(protectedCluster);
    await vi.waitFor(() => expect(page.facts.isDeleteProtected(protectedPlayhouse)).toBe(true));
  });
});
