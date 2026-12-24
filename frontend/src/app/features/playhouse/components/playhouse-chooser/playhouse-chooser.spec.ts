import { SimpleChange, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { PlayroomStateService } from '../../../../core/services/playroom-state';
import { ScopeService } from '../../../../core/services/scope';
import {
  type OrganisationEntry,
  type PlayhouseEntry,
  wailsApi,
} from '../../../../core/services/wails-api';
import { PlayhouseChooserComponent } from './playhouse-chooser';

function listed(overrides: Partial<PlayhouseEntry>): PlayhouseEntry {
  return {
    Slug: 'playhouse-demo',
    Identity: 'demo-1',
    Status: 'running',
    Region: 'eu-west-1',
    Version: 'v1.34.1',
    Organisation: '',
    Environment: '',
    Context: '',
    CloudAccount: '',
    LayoutVersion: 5,
    LayoutStatus: 'current',
    HTTPProxySupport: 'supported',
    IdleStopSupport: 'supported',
    ...overrides,
  };
}

describe('Playhouse chooser', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [PlayhouseChooserComponent],
      providers: [
        MessageService,
        provideRouter([{ path: 'rooms', children: [] }]),
        {
          provide: ScopeService,
          useValue: {
            currentOrganisation: signal('example'),
            currentContext: signal('example-context'),
            switching: signal(false),
          },
        },
      ],
    }).compileComponents();
    vi.spyOn(wailsApi, 'listContexts').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'listOrganisations').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'getPlayhouseCluster').mockReturnValue(new Promise(() => undefined));
    vi.spyOn(wailsApi, 'listClusterVersions').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'listPlayrooms').mockResolvedValue([]);
    // Opening a playhouse also makes it the terminal's default; keep that quiet here.
    vi.spyOn(wailsApi, 'getCachedPlayhouse').mockResolvedValue('');
    vi.spyOn(wailsApi, 'usePlayhouse').mockResolvedValue();
  });

  afterEach(() => vi.restoreAllMocks());

  async function open(playhouses: PlayhouseEntry[]) {
    vi.spyOn(wailsApi, 'listPlayhouses').mockResolvedValue(playhouses);
    const fixture = TestBed.createComponent(PlayhouseChooserComponent);
    fixture.componentInstance.visible = true;
    fixture.componentInstance.ngOnChanges({ visible: new SimpleChange(false, true, true) });
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it.each([
    ['context', '#chooser-context'],
    ['organisation', '#chooser-organisations [role="listbox"]'],
  ] as const)('focuses the %s field when asked to', async (field, selector) => {
    vi.spyOn(wailsApi, 'listPlayhouses').mockResolvedValue([]);
    vi.mocked(wailsApi.listOrganisations).mockResolvedValue([
      { Slug: 'example', Name: 'Example' } as OrganisationEntry,
    ]);
    const fixture = TestBed.createComponent(PlayhouseChooserComponent);
    fixture.componentInstance.initialField = field;
    fixture.componentInstance.visible = true;
    fixture.componentInstance.ngOnChanges({ visible: new SimpleChange(false, true, true) });
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();

    const target = document.body.querySelector<HTMLElement>(selector);
    expect(target).not.toBeNull();
    expect(document.activeElement).toBe(target);
  });

  const options = () =>
    [...document.body.querySelectorAll('.playhouse-option')].map((option) =>
      (option.textContent ?? '').replace(/\s+/g, ' ').trim(),
    );

  it('shows the environment and cloud account as soon as the list loads, before any cluster read', async () => {
    const fixture = await open([
      listed({ Environment: 'production', CloudAccount: 'Hetzner prod (hetzner)' }),
    ]);
    expect(options()[0]).toContain('production');
    expect(options()[0]).toContain('Hetzner prod (hetzner)');
    fixture.destroy();
  });

  it('shows nothing for an environment or cloud account an older acloud did not report', async () => {
    const fixture = await open([listed({})]);
    expect(document.body.querySelector('.playhouse-scope')).toBeNull();
    fixture.destroy();
  });

  it('tells same-named playhouses in different environments apart', async () => {
    const fixture = await open([
      listed({ Identity: 'a', Environment: 'production' }),
      listed({ Identity: 'b', Environment: 'staging' }),
    ]);
    const [production, staging] = options();
    expect(production).toContain('production');
    expect(staging).toContain('staging');

    const radios = document.body.querySelectorAll<HTMLInputElement>(
      'input[name="chooser-playhouse"]',
    );
    radios[1].click();
    fixture.detectChanges();
    expect(fixture.componentInstance.selectedReference()).toBe('staging/playhouse-demo');
    expect(fixture.componentInstance.selectedPlayhouse()?.Identity).toBe('b');
    expect(radios[0].checked).toBe(false);

    fixture.componentInstance.openPlayhouse();
    expect(TestBed.inject(PlayroomStateService).playhouse()).toBe('staging/playhouse-demo');
    fixture.destroy();
  });

  it('opens a unique playhouse by its slug', async () => {
    const fixture = await open([listed({ Environment: 'production' })]);
    document.body.querySelector<HTMLInputElement>('input[name="chooser-playhouse"]')?.click();
    fixture.componentInstance.openPlayhouse();
    expect(TestBed.inject(PlayroomStateService).playhouse()).toBe('playhouse-demo');
    fixture.destroy();
  });
});
