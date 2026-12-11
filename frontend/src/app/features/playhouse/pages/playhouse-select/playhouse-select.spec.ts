import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { dummyClusterDetails, dummyPlayhouses } from '../../../../core/dummy/fixtures';
import { PlayhouseJobsService } from '../../../../core/services/playhouse-jobs';
import { PlayroomStateService } from '../../../../core/services/playroom-state';
import { ScopeService } from '../../../../core/services/scope';
import { PlayhouseEntry, wailsApi } from '../../../../core/services/wails-api';
import { PlayhouseSelectPageComponent } from './playhouse-select';

describe('Playhouse versions', () => {
  beforeEach(async () => {
    vi.spyOn(wailsApi, 'listPlayhouses').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'listClusterVersions').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'listPlayrooms').mockResolvedValue([]);
    await TestBed.configureTestingModule({
      imports: [PlayhouseSelectPageComponent],
      providers: [MessageService, provideRouter([])],
    }).compileComponents();
  });

  afterEach(() => vi.restoreAllMocks());

  it('shows cluster transitions and keeps the listed status if a cluster read fails', async () => {
    const [running, provisioning] = dummyPlayhouses['development/platform'];
    vi.mocked(wailsApi.listPlayhouses).mockResolvedValue([running, provisioning]);
    vi.spyOn(wailsApi, 'getPlayhouseCluster').mockImplementation((identity) =>
      identity === provisioning.Identity
        ? Promise.resolve(dummyClusterDetails(provisioning))
        : Promise.reject(new Error('Cluster detail unavailable')),
    );
    const fixture = TestBed.createComponent(PlayhouseSelectPageComponent);
    fixture.detectChanges();

    await vi.waitFor(() => {
      expect(fixture.componentInstance.facts.status(provisioning)?.label).toBe('Provisioning');
    });
    expect(fixture.componentInstance.facts.status(running)?.label).toBe('Running');
    expect(wailsApi.getPlayhouseCluster).toHaveBeenCalledTimes(2);
  });

  async function renderVersions(
    LayoutStatus: string,
    LayoutVersion: number | null = 3,
    Version = '1.33.4',
  ) {
    TestBed.inject(PlayroomStateService).selectPlayhouse('playhouse-demo');
    const fixture = TestBed.createComponent(PlayhouseSelectPageComponent);
    await fixture.whenStable();
    const playhouse: PlayhouseEntry = {
      Slug: 'playhouse-demo',
      Identity: 'demo',
      Region: 'eu',
      Status: 'ready',
      LayoutStatus,
      LayoutVersion,
      Version,
    };
    fixture.componentInstance.playhouses.set([playhouse]);
    fixture.detectChanges();
    return fixture;
  }

  it.each([
    ['current', 'Up to date', false],
    ['outdated', 'Update available', true],
    ['newer', 'Needs newer acloud', false],
    ['unknown', 'Unknown', false],
  ] as const)(
    'shows %s consistently in the table, folded row and selected panel',
    async (status, label, actionable) => {
      const fixture = await renderVersions(status);
      const summaries = (fixture.nativeElement as HTMLElement).querySelectorAll('.version-summary');
      expect(summaries.length).toBe(3);
      for (const summary of summaries) {
        expect(summary.textContent).toContain('Layout v3');
        expect(summary.textContent).toContain('Kubernetes 1.33.4');
        expect(summary.textContent).toContain(label);
        expect(!!summary.querySelector('button')).toBe(actionable);
      }
      if (actionable) {
        const openUpdate = vi
          .spyOn(fixture.componentInstance, 'askUpdate')
          .mockImplementation(() => {});
        summaries[0].querySelector('button')!.click();
        expect(openUpdate).toHaveBeenCalledWith(
          expect.objectContaining({ Slug: 'playhouse-demo' }),
          expect.any(MouseEvent),
        );
      }
    },
  );

  it('labels missing versions as unknown without inventing a version', async () => {
    const fixture = await renderVersions('unknown', null, '');
    const summary = fixture.nativeElement.querySelector('.version-summary') as HTMLElement;
    expect(summary.textContent).toContain('Layout unknown');
    expect(summary.textContent).not.toContain('Kubernetes');
    expect(summary.textContent).not.toContain('v0');
  });

  it('keeps setup resume available instead of offering an ordinary layout update', async () => {
    const jobs = TestBed.inject(PlayhouseJobsService);
    vi.spyOn(jobs, 'canResume').mockReturnValue(true);
    const resume = vi.spyOn(jobs, 'resume').mockImplementation(() => {});
    const fixture = await renderVersions('outdated');
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.version-summary button')).toBeNull();
    root
      .querySelector<HTMLButtonElement>('[aria-label="Resume the setup of playhouse-demo"]')!
      .click();
    expect(resume).toHaveBeenCalledWith('playhouse-demo');
  });
});

describe('No playhouses in the organisation', () => {
  beforeEach(async () => {
    vi.spyOn(wailsApi, 'listPlayhouses').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'getCurrentContext').mockResolvedValue('development');
    vi.spyOn(wailsApi, 'getCurrentOrganisation').mockResolvedValue('new-team');
    vi.spyOn(wailsApi, 'listContexts').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'listOrganisations').mockResolvedValue([]);
    await TestBed.configureTestingModule({
      imports: [PlayhouseSelectPageComponent],
      providers: [MessageService, provideRouter([])],
    }).compileComponents();
  });

  afterEach(() => vi.restoreAllMocks());

  async function renderEmptyOrganisation() {
    await TestBed.inject(ScopeService).loadContextAndOrganisation();
    const fixture = TestBed.createComponent(PlayhouseSelectPageComponent);
    await fixture.whenStable();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const button = (label: string) =>
      [...root.querySelectorAll('button')].find((element) => element.textContent?.includes(label))!;
    return { fixture, root, button };
  }

  it('says the organisation has none and offers to create one or switch', async () => {
    const { fixture, root, button } = await renderEmptyOrganisation();
    expect(root.querySelector('.empty-state-title')?.textContent).toContain(
      'No playhouses in new-team',
    );

    button('Create a playhouse').click();
    expect(fixture.componentInstance.showCreate).toBe(true);

    button('Switch organisation').click();
    expect(fixture.componentInstance.showPlayhouseChooser).toBe(true);
  });
});
