import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Tooltip } from 'primeng/tooltip';
import { Playroom } from '../../models';
import { PLAYROOM_CONNECTIONS } from '../../utils/playroom-connection';
import { PlayroomCardComponent } from './playroom-card';

/** Angular may reorder classes when a binding changes, so compare them as a set. */
const iconClasses = (chip: HTMLElement): string[] =>
  [...(chip.querySelector('i')?.classList ?? [])].sort();

const room: Playroom = {
  name: 'demo',
  owner: 'me',
  status: 'ready',
  rawStatus: '',
  ageMin: 1,
  disk: '10Gi',
  diskType: 'persistent',
  host: 'demo.example',
  image: 'default',
  cpuReq: '1',
  cpuLim: '2',
  memReq: '1Gi',
  memLim: '2Gi',
  ports: '',
  system: 'writable',
  capabilityProfile: 'minimal',
  capabilityAdditions: [],
  outdated: false,
  playhouse: 'playhouse-demo',
  ephemeral: false,
  env: [],
  git: [],
  copy: [],
};

describe('PlayroomCardComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [PlayroomCardComponent] }).compileComponents();
  });

  it('shows reported usage and removes it when a refreshed room has no stats', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    const root = fixture.nativeElement as HTMLElement;
    fixture.componentRef.setInput('room', { ...room, memUsed: '1.1Gi' });
    fixture.detectChanges();

    const usage = root.querySelector('[aria-label="Live usage"]');
    expect(usage?.textContent).toContain('Memory used');
    expect(usage?.textContent).toContain('1.1 / 2 GiB');
    expect(usage?.querySelectorAll('.card-usage-item')).toHaveLength(1);

    fixture.componentRef.setInput('room', room);
    fixture.detectChanges();
    expect(root.querySelector('[aria-label="Live usage"]')).toBeNull();
  });

  it.each(['compact', 'large'] as const)(
    'shows the status as one icon chip with the raw status in its tooltip on a %s card',
    (size) => {
      const fixture = TestBed.createComponent(PlayroomCardComponent);
      fixture.componentRef.setInput('size', size);
      fixture.componentRef.setInput('room', {
        ...room,
        status: 'creating',
        rawStatus: 'Pending',
      });
      fixture.detectChanges();

      const chip = fixture.debugElement.query(By.css('.card-status-chip'));
      const element = chip.nativeElement as HTMLElement;
      expect(element.textContent?.trim()).toBe('Creating');
      expect(element.getAttribute('tabindex')).toBe('0');
      expect(iconClasses(element)).toEqual(['pi', 'pi-spin', 'pi-spinner']);
      expect(element.querySelector('i')?.getAttribute('aria-hidden')).toBe('true');
      expect(chip.injector.get(Tooltip).content).toBe(
        'Provisioning · waiting for readiness. Reported status: Pending',
      );
      expect(fixture.nativeElement.textContent).not.toContain('Pending');

      fixture.componentRef.setInput('room', room);
      fixture.detectChanges();
      expect(element.textContent?.trim()).toBe('Ready');
      expect(iconClasses(element)).toEqual(['pi', 'pi-check-circle']);
      expect(chip.injector.get(Tooltip).content).toBe('Running · host assigned');
    },
  );

  describe.each(['compact', 'large'] as const)('%s startup progress', (size) => {
    it.each([
      ['creating', 'Provisioning · waiting for readiness'],
      ['starting', 'Scaled to 1 · waiting for readiness'],
    ] as const)('shows %s progress and preserves the actions row', (status, description) => {
      const fixture = TestBed.createComponent(PlayroomCardComponent);
      fixture.componentRef.setInput('size', size);
      fixture.componentRef.setInput('room', { ...room, status, host: '' });
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      const progress = root.querySelector<HTMLElement>('.card-progress')!;
      expect(progress.textContent?.trim()).toBe(description);
      expect(iconClasses(progress)).toEqual(['pi', 'pi-spin', 'pi-spinner']);
      expect(progress.querySelector('i')?.getAttribute('aria-hidden')).toBe('true');
      expect(progress.hasAttribute('role')).toBe(false);
      expect(root.querySelector('.card-connection')).toBeNull();
      expect(root.querySelector('article')?.hasAttribute('aria-describedby')).toBe(false);
      expect(root.querySelectorAll('.card-actions button')).toHaveLength(1);
      expect(root.querySelector('.card-actions button')?.getAttribute('aria-label')).toBe(
        'More actions for playroom demo',
      );

      const hint = 'Starting a node can take a few minutes.';
      fixture.componentRef.setInput('nodeStartHint', hint);
      fixture.componentRef.setInput('pendingOperation', 'Starting');
      fixture.detectChanges();
      expect(progress.querySelector('.card-progress-hint')?.textContent?.trim()).toBe(hint);
      const hintId = root.querySelector('article')?.getAttribute('aria-describedby');
      expect(progress.querySelector('.card-progress-hint')?.id).toBe(hintId);
      expect(root.querySelector('.card-head')?.textContent).not.toContain(hint);
      expect(root.querySelector('.card-actions [role="status"]')?.textContent).toBe('Starting…');
      expect(root.querySelector<HTMLButtonElement>('.card-actions button')?.disabled).toBe(true);

      fixture.componentRef.setInput('nodeStartHint', null);
      fixture.detectChanges();
      expect(progress.querySelector('.card-progress-hint')).toBeNull();
      expect(root.querySelector('article')?.hasAttribute('aria-describedby')).toBe(false);

      fixture.componentRef.setInput('room', room);
      fixture.detectChanges();
      expect(root.querySelector('.card-progress')).toBeNull();
      expect(root.querySelector('.card-connection')).not.toBeNull();
    });

    it.each(['ready', 'stopped', 'failed', 'deleting', 'no-host', 'unknown'] as const)(
      'keeps the connection line for %s',
      (status) => {
        const fixture = TestBed.createComponent(PlayroomCardComponent);
        fixture.componentRef.setInput('size', size);
        fixture.componentRef.setInput('room', { ...room, status });
        fixture.detectChanges();
        const root = fixture.nativeElement as HTMLElement;
        expect(root.querySelector('.card-progress')).toBeNull();
        expect(root.querySelector('.card-connection')).not.toBeNull();
      },
    );
  });

  it('draws a meter only when usage and limit are both reported', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    const root = fixture.nativeElement as HTMLElement;
    fixture.componentRef.setInput('room', { ...room, memUsed: '1Gi', cpuUsed: '1', cpuLim: '' });
    fixture.detectChanges();

    const meters = root.querySelectorAll('[role="meter"]');
    expect(meters).toHaveLength(1);
    expect(meters[0].getAttribute('aria-label')).toBe('Memory used');
    expect(meters[0].getAttribute('aria-valuenow')).toBe('50');
    expect(meters[0].getAttribute('aria-valuetext')).toBe('1 / 2 GiB');
    expect(root.querySelector('[aria-label="Live usage"]')?.textContent).toContain('1 cores');
  });

  it('emits the connect action without opening the card', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    const component = fixture.componentInstance;
    component.room = room;
    const openRoom = vi.fn();
    const connectRoom = vi.fn();
    component.openRoom.subscribe(openRoom);
    component.connectRoom.subscribe(connectRoom);
    fixture.detectChanges();

    const connect = fixture.nativeElement.querySelector(
      '[aria-label="Connect to playroom demo"]',
    ) as HTMLElement;
    connect.click();

    expect(connectRoom).toHaveBeenCalledWith('demo');
    expect(openRoom).not.toHaveBeenCalled();
  });

  it('labels Open and Stop in the large layout and emits their existing actions', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    const root = fixture.nativeElement as HTMLElement;
    const component = fixture.componentInstance;
    fixture.componentRef.setInput('room', room);
    const openEditor = vi.fn();
    const stop = vi.fn();
    const openDetails = vi.fn();
    component.openInEditor.subscribe(openEditor);
    component.stopRoom.subscribe(stop);
    component.openRoom.subscribe(openDetails);
    fixture.detectChanges();

    const editorButton = () =>
      root.querySelector<HTMLButtonElement>('[aria-label="Open playroom demo in editor"]')!;
    const stopButton = () =>
      root.querySelector<HTMLButtonElement>('[aria-label="Stop playroom demo"]')!;
    expect(editorButton().textContent?.trim()).toBe('');
    expect(stopButton().textContent?.trim()).toBe('');

    fixture.componentRef.setInput('size', 'large');
    fixture.detectChanges();
    expect(editorButton().textContent?.trim()).toBe('Open');
    expect(stopButton().textContent?.trim()).toBe('Stop');
    expect(root.querySelector('.card-metadata')?.textContent).toContain('default');
    expect(root.querySelector('.card-host')?.textContent).toBe('demo.example');
    editorButton().click();
    stopButton().click();
    expect(openEditor).toHaveBeenCalledExactlyOnceWith('demo');
    expect(stop).toHaveBeenCalledExactlyOnceWith('demo');
    expect(openDetails).not.toHaveBeenCalled();
  });

  it.each([
    ['demo.example.ts.net', 'tailscale', 'Tailscale', 'pi pi-shield'],
    ['tunnel', 'tunnel', 'Port-forward tunnel', 'pi pi-arrow-right-arrow-left'],
    ['1.2.3.4:30022', 'nodeport', 'NodePort', 'pi pi-server'],
    ['demo.example', 'loadbalancer', 'Load balancer', 'pi pi-sitemap'],
  ] as const)(
    'shows host %s as a %s badge on compact and large cards',
    (host, type, label, icon) => {
      const fixture = TestBed.createComponent(PlayroomCardComponent);
      const root = fixture.nativeElement as HTMLElement;
      fixture.componentRef.setInput('room', { ...room, host });

      for (const size of ['compact', 'large']) {
        fixture.componentRef.setInput('size', size);
        fixture.detectChanges();
        const badge = root.querySelector<HTMLElement>('.card-connection-badge');
        expect(badge?.getAttribute('role')).toBe('img');
        expect(badge?.getAttribute('aria-label')).toBe(`Connection: ${label}`);
        expect(badge?.tabIndex).toBe(0);
        expect(badge?.querySelector('i')?.className).toBe(icon);
        const tooltip = fixture.debugElement
          .query(By.css('.card-connection-badge'))
          .injector.get(Tooltip).content;
        expect(tooltip).toBe(`${label} — ${PLAYROOM_CONNECTIONS[type].description}`);
        expect(root.querySelector('.card-host')?.textContent ?? null).toBe(
          type === 'tunnel' ? null : host,
        );
        if (type === 'tunnel') {
          expect(root.querySelector('.card-connection')?.textContent).toContain(label);
        } else {
          expect(root.querySelector('.card-connection')?.textContent).not.toContain(label);
        }
      }
    },
  );

  it.each(['compact', 'large'])(
    'copies the exact SSH host without opening a %s card',
    async (size) => {
      vi.useFakeTimers();
      const writeText = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal('navigator', { userAgent: navigator.userAgent, clipboard: { writeText } });
      const fixture = TestBed.createComponent(PlayroomCardComponent);
      try {
        fixture.componentRef.setInput('room', { ...room, host: '1.2.3.4:30022' });
        fixture.componentRef.setInput('size', size);
        const open = vi.fn();
        const connect = vi.fn();
        fixture.componentInstance.openRoom.subscribe(open);
        fixture.componentInstance.doubleClickRoom.subscribe(connect);
        fixture.detectChanges();
        const button = fixture.nativeElement.querySelector(
          '[aria-label="Copy SSH host for demo"]',
        ) as HTMLButtonElement;
        expect(button).not.toBeNull();
        button.click();
        button.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
        await vi.advanceTimersByTimeAsync(600);
        fixture.detectChanges();
        expect(writeText).toHaveBeenCalledExactlyOnceWith('1.2.3.4:30022');
        expect(button.textContent).toContain('Copied');
        expect(open).not.toHaveBeenCalled();
        expect(connect).not.toHaveBeenCalled();
        fixture.componentRef.setInput('room', { ...room, host: 'other.example' });
        fixture.detectChanges();
        expect(button.textContent).not.toContain('Copied');
      } finally {
        fixture.destroy();
        vi.unstubAllGlobals();
        vi.useRealTimers();
      }
    },
  );

  it.each(['tunnel', '', '  '])('does not show or copy a non-address host %s', async (host) => {
    const writeText = vi.fn();
    vi.stubGlobal('navigator', { userAgent: navigator.userAgent, clipboard: { writeText } });
    try {
      const fixture = TestBed.createComponent(PlayroomCardComponent);
      fixture.componentRef.setInput('room', { ...room, host });
      fixture.detectChanges();
      expect(
        fixture.nativeElement.querySelector('[aria-label="Copy SSH host for demo"]'),
      ).toBeNull();
      expect(fixture.nativeElement.querySelector('.card-host')).toBeNull();
      await fixture.componentInstance.copyHost();
      expect(writeText).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps Not reported without a badge when the connection type is unknown', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    const root = fixture.nativeElement as HTMLElement;
    fixture.componentRef.setInput('room', { ...room, host: '' });
    fixture.detectChanges();

    expect(root.querySelector('.card-connection-badge')).toBeNull();
    expect(root.querySelector('.card-connection')?.textContent?.trim()).toBe('Not reported');
    expect(root.querySelector('.card-host')).toBeNull();
  });

  it.each([
    [false, 'Persistent storage', 'pi pi-save', 'Persistent storage — the disk survives a stop'],
    [
      true,
      'Ephemeral storage',
      'pi pi-stopwatch',
      'Ephemeral storage — the disk is discarded when the playroom goes',
    ],
  ])(
    'shows storage kind (ephemeral %s) as an icon on compact and large cards',
    (ephemeral, name, icon, description) => {
      const fixture = TestBed.createComponent(PlayroomCardComponent);
      const root = fixture.nativeElement as HTMLElement;
      fixture.componentRef.setInput('room', {
        ...room,
        diskType: ephemeral ? 'ephemeral' : 'persistent',
        ephemeral,
      });

      for (const size of ['compact', 'large']) {
        fixture.componentRef.setInput('size', size);
        fixture.detectChanges();
        const chip = root.querySelector<HTMLElement>('.card-storage-kind');
        expect(chip?.getAttribute('role')).toBe('img');
        expect(chip?.getAttribute('aria-label')).toBe(name);
        expect(chip?.tabIndex).toBe(0);
        expect(chip?.querySelector('i')?.className).toBe(icon);
        expect(chip?.textContent?.trim()).toBe('');
        const tooltip = fixture.debugElement
          .query(By.css('.card-storage-kind'))
          .injector.get(Tooltip).content;
        expect(tooltip).toBe(description);
      }
    },
  );

  it.each(['compact', 'large'])('hides unreported storage on a %s card', (size) => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    fixture.componentRef.setInput('room', { ...room, diskType: '', ephemeral: false });
    fixture.componentRef.setInput('size', size);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.card-storage-kind')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Persistent storage');
  });

  it('opens Update from the outdated badge without opening the card', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    const component = fixture.componentInstance;
    component.room = { ...room, outdated: true };
    const openRoom = vi.fn();
    const editRoom = vi.fn();
    component.openRoom.subscribe(openRoom);
    component.editRoom.subscribe(editRoom);
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('button.card-outdated') as HTMLElement).click();

    expect(editRoom).toHaveBeenCalledWith('demo');
    expect(openRoom).not.toHaveBeenCalled();
  });

  // playroom update refuses a disposable room, so its badge is not a button.
  it('shows an outdated disposable room without offering Update', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    fixture.componentInstance.room = { ...room, outdated: true, ephemeral: true };
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('button.card-outdated')).toBeNull();
    expect(fixture.nativeElement.querySelector('.card-outdated')?.textContent).toContain(
      'Recreate to update',
    );
  });
  afterEach(() => vi.useRealTimers());

  it('opens details on a single click and cancels navigation for a double click', async () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    fixture.componentInstance.room = room;
    const open = vi.fn();
    const doubleClick = vi.fn();
    fixture.componentInstance.openRoom.subscribe(open);
    fixture.componentInstance.doubleClickRoom.subscribe(doubleClick);
    fixture.detectChanges();
    const card = fixture.nativeElement.querySelector('article') as HTMLElement;
    card.click();
    await vi.advanceTimersByTimeAsync(500);
    expect(open).toHaveBeenCalledOnce();
    open.mockClear();
    card.click();
    card.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }));
    card.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(500);
    expect(open).not.toHaveBeenCalled();
    expect(doubleClick).toHaveBeenCalledExactlyOnceWith('demo');
  });

  it('ignores double clicks on controls, unavailable rooms and pending operations', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    const component = fixture.componentInstance;
    component.room = room;
    const doubleClick = vi.fn();
    component.doubleClickRoom.subscribe(doubleClick);
    fixture.detectChanges();
    fixture.nativeElement
      .querySelector('p-button')
      .dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    const card = fixture.nativeElement.querySelector('article');
    component.pendingOperation = 'Stopping';
    card.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    component.pendingOperation = '';
    component.room = { ...room, status: 'stopped' };
    card.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(doubleClick).not.toHaveBeenCalled();
  });

  it('copies the SSH alias from the menu and shows Copied', async () => {
    const copy = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { userAgent: navigator.userAgent, clipboard: { writeText: copy } });
    try {
      const fixture = TestBed.createComponent(PlayroomCardComponent);
      fixture.componentInstance.room = room;
      await fixture.componentInstance.copySshCommand();
      expect(copy).toHaveBeenCalledWith('ssh playroom-demo');
      expect(fixture.componentInstance.menuItems().some((item) => item.label === 'Copied')).toBe(
        true,
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('emits pin changes without opening the card and exposes its pressed state', async () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    fixture.componentInstance.room = { ...room, status: 'stopped' };
    const pin = vi.fn();
    const open = vi.fn();
    fixture.componentInstance.pinRoom.subscribe(pin);
    fixture.componentInstance.openRoom.subscribe(open);
    fixture.detectChanges();
    (
      fixture.nativeElement.querySelector('[aria-label="Pin playroom demo"]') as HTMLButtonElement
    ).click();
    await vi.advanceTimersByTimeAsync(500);
    expect(pin).toHaveBeenCalledExactlyOnceWith('demo');
    expect(open).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('article.stopped')).not.toBeNull();
    fixture.componentRef.setInput('pinned', true);
    fixture.detectChanges();
    expect(
      fixture.nativeElement
        .querySelector('[aria-label="Unpin playroom demo"]')
        .getAttribute('aria-pressed'),
    ).toBe('true');
  });
});

describe('Card image name', () => {
  const fullImage = 'registry.example.test/playrooms/opencode:latest';

  function imageTooltip(fixture: ComponentFixture<PlayroomCardComponent>, selector: string) {
    return fixture.debugElement.query(By.css(selector)).injector.get(Tooltip);
  }

  it.each([
    ['compact', '.card-sub .card-image'],
    ['large', '.card-metadata .card-info-val'],
  ] as const)(
    'shows the short name on a %s card with the full image in a keyboard tooltip',
    (size, selector) => {
      const fixture = TestBed.createComponent(PlayroomCardComponent);
      fixture.componentRef.setInput('room', { ...room, image: fullImage });
      fixture.componentRef.setInput('size', size);
      fixture.detectChanges();

      const image = fixture.nativeElement.querySelector(selector) as HTMLElement;
      expect(image.textContent?.trim()).toBe('opencode:latest');
      expect(image.getAttribute('tabindex')).toBe('0');
      const tooltip = imageTooltip(fixture, selector);
      expect(tooltip.content).toBe(fullImage);
      expect(tooltip.disabled).toBe(false);
    },
  );

  it('leaves a short image without a tooltip and shows Not reported for no image', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    fixture.componentRef.setInput('room', room);
    fixture.componentRef.setInput('size', 'large');
    fixture.detectChanges();
    const selector = '.card-metadata .card-info-val';
    const image = fixture.nativeElement.querySelector(selector) as HTMLElement;

    expect(image.textContent?.trim()).toBe('default');
    expect(image.hasAttribute('tabindex')).toBe(false);
    expect(imageTooltip(fixture, selector).disabled).toBe(true);

    fixture.componentRef.setInput('room', { ...room, image: '' });
    fixture.detectChanges();
    expect(image.textContent?.trim()).toBe('Not reported');
  });
});

describe('Create similar card action', () => {
  it('emits the source room name from the overflow menu', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    fixture.componentRef.setInput('room', room);
    const component = fixture.componentInstance;
    const emitted = vi.fn();
    component.createSimilarRoom.subscribe(emitted);
    component
      .menuItems()
      .find((item) => item.label === 'Create similar')
      ?.command?.({});
    expect(emitted).toHaveBeenCalledWith(room.name);
  });
});

describe('Card selection', () => {
  it('selects on Command-click, Shift-click and keyboard without opening details', async () => {
    vi.useFakeTimers();
    try {
      const fixture = TestBed.createComponent(PlayroomCardComponent);
      fixture.componentRef.setInput('room', room);
      fixture.componentRef.setInput('currentUser', 'me');
      const component = fixture.componentInstance;
      const select = vi.fn();
      const open = vi.fn();
      component.selectRoom.subscribe(select);
      component.openRoom.subscribe(open);
      fixture.detectChanges();
      const card = fixture.nativeElement.querySelector('article');
      card.dispatchEvent(new MouseEvent('click', { bubbles: true, metaKey: true }));
      expect(select).toHaveBeenLastCalledWith({ name: 'demo', shiftKey: false });
      card.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
      expect(select).toHaveBeenLastCalledWith({ name: 'demo', shiftKey: true });
      fixture.componentRef.setInput('selectMode', true);
      fixture.detectChanges();
      card.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
      expect(select).toHaveBeenCalledTimes(3);
      const checkbox = fixture.nativeElement.querySelector(
        'input[type=checkbox]',
      ) as HTMLInputElement;
      checkbox.click();
      expect(select).toHaveBeenCalledTimes(4);
      await vi.advanceTimersByTimeAsync(500);
      expect(open).not.toHaveBeenCalled();
      fixture.componentRef.setInput('currentUser', 'someone-else');
      fixture.detectChanges();
      expect(checkbox.disabled).toBe(true);
      card.click();
      expect(select).toHaveBeenCalledTimes(4);
      fixture.destroy();
    } finally {
      vi.useRealTimers();
    }
  });
});
