import { By } from '@angular/platform-browser';
import { Tooltip } from 'primeng/tooltip';
import { TestBed } from '@angular/core/testing';
import { listingToRoom } from '../../utils';
import { PlayroomRowComponent } from './playroom-row';

const room = listingToRoom(
  {
    Name: 'demo',
    Owner: 'me',
    Status: 'Ready',
    Image: 'ubuntu',
    CPURequest: '1',
    CPULimit: '2',
    MemRequest: '1Gi',
    MemLimit: '2Gi',
    DiskSize: '10Gi',
    Ports: [{ Port: 8080, TargetPort: 3000 }],
    CreatedAt: '2026-01-01T00:00:00Z',
  },
  'playhouse-platform-dev',
);

function createRow() {
  const fixture = TestBed.createComponent(PlayroomRowComponent);
  fixture.componentRef.setInput('room', room);
  fixture.componentRef.setInput('currentUser', 'me');
  fixture.detectChanges();
  return fixture;
}

describe('PlayroomRowComponent', () => {
  afterEach(() => vi.useRealTimers());

  it('shows live usage as small meters and keeps the configured size in its column', () => {
    const fixture = createRow();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[aria-label="Live usage"]')).toBeNull();

    fixture.componentRef.setInput('room', { ...room, cpuUsed: '120m', diskUsed: '3.2Gi' });
    fixture.detectChanges();
    const usage = root.querySelector('[aria-label="Live usage"]') as HTMLElement;
    expect([...usage.querySelectorAll('.row-meter-label')].map((el) => el.textContent)).toEqual([
      'CPU',
      'Disk',
    ]);
    expect(usage.querySelectorAll('[role="meter"]')).toHaveLength(2);
    expect(root.querySelector('.room-size')?.textContent).toContain('CPU 1 / 2');
  });

  it('keeps the numbers of a meter in the tooltip below 80% and shows the figure from 80%', () => {
    const fixture = createRow();
    const root = fixture.nativeElement as HTMLElement;
    fixture.componentRef.setInput('room', { ...room, cpuUsed: '120m', memUsed: '1.7Gi' });
    fixture.detectChanges();

    const usage = fixture.debugElement.query(By.css('.row-usage'));
    expect(usage.injector.get(Tooltip).content).toBe(
      'CPU used 0.12 / 2 cores · Memory used 1.7 / 2 GiB',
    );
    const figures = [...root.querySelectorAll('.row-meter')].map((meter) => ({
      warning: meter.classList.contains('warning'),
      figure: meter.querySelector('.row-meter-figure')?.textContent?.trim() ?? null,
    }));
    expect(figures).toEqual([
      { warning: false, figure: null },
      { warning: true, figure: '85%' },
    ]);
  });

  it('spells the value out when the limit is unknown, because there is no bar to draw', () => {
    const fixture = createRow();
    fixture.componentRef.setInput('room', { ...room, cpuLim: '', cpuUsed: '120m' });
    fixture.detectChanges();
    const meter = fixture.nativeElement.querySelector('.row-meter') as HTMLElement;
    expect(meter.querySelector('[role="meter"]')).toBeNull();
    expect(meter.textContent).toContain('0.12 cores');
  });

  it('renders six cells and puts the image and the age under the name', () => {
    const fixture = createRow();
    const cells = [...fixture.nativeElement.querySelectorAll('td')] as HTMLElement[];
    expect(cells).toHaveLength(6);
    const sub = cells[0].querySelector('.row-sub') as HTMLElement;
    expect(sub.querySelector('.row-image')?.textContent?.trim()).toBe('ubuntu');
    expect(sub.querySelector('.row-sub-age')?.textContent).toMatch(
      /\bAge \d+[mhd]|Age Not reported/,
    );
    expect(cells.slice(1, 3).map((cell) => cell.textContent?.trim())).toEqual(['Ready', 'you']);
    expect(cells[3].textContent).toContain('CPU 1 / 2');
    expect(cells[3].textContent).toContain('Memory 1Gi / 2Gi');
    expect(cells[3].textContent).toContain('Disk 10Gi');
    expect(cells[4].textContent).toContain('8080 → 3000');
    fixture.componentRef.setInput(
      'room',
      listingToRoom({ Name: 'unknown' }, 'playhouse-platform-dev'),
    );
    fixture.detectChanges();
    expect(cells[0].querySelector('.row-image')?.textContent).toContain('Image not reported');
    expect(cells[0].querySelector('.row-sub-age')?.textContent).toContain('Not reported');
    expect(cells[2].textContent).toContain('Not reported');
    expect(cells[3].textContent).toContain('CPU Not reported');
    expect(cells[4].textContent).toContain('Not reported');
    fixture.componentRef.setInput(
      'room',
      listingToRoom({ Name: 'empty', Ports: [] }, 'playhouse-platform-dev'),
    );
    fixture.detectChanges();
    expect(cells[4].textContent).toContain('None');
  });

  it('uses the card owner label and keeps full owner, name and image in keyboard tooltips', () => {
    const fixture = createRow();
    const cells = fixture.nativeElement.querySelectorAll('td');
    expect(cells[2].textContent.trim()).toBe('you');
    expect(
      fixture.debugElement.query(By.css('td:nth-child(3) .truncate')).injector.get(Tooltip).content,
    ).toBe('me');
    expect(fixture.debugElement.query(By.css('.row-name')).injector.get(Tooltip).content).toBe(
      'demo',
    );
    expect(fixture.debugElement.query(By.css('.row-image')).injector.get(Tooltip).content).toBe(
      'ubuntu',
    );
    fixture.componentRef.setInput('room', { ...room, owner: 'other@example.test' });
    fixture.detectChanges();
    expect(cells[2].textContent.trim()).toBe('other');
    expect(
      fixture.debugElement.query(By.css('td:nth-child(3) .truncate')).injector.get(Tooltip).content,
    ).toBe('other@example.test');
    fixture.componentRef.setInput('room', { ...room, ephemeral: true });
    fixture.detectChanges();
    expect(cells[2].textContent.trim()).toBe('you · ephemeral');
  });

  it('shows the short image name and keeps the full image in its tooltip', () => {
    const fixture = createRow();
    const fullImage = 'registry.example.test/playrooms/opencode:latest';
    fixture.componentRef.setInput('room', { ...room, image: fullImage });
    fixture.detectChanges();
    const image = fixture.debugElement.query(By.css('.row-image'));
    expect(image.nativeElement.textContent.trim()).toBe('opencode:latest');
    expect(image.injector.get(Tooltip).content).toBe(fullImage);
  });

  it('puts the card status icon before the label and the raw status in its tooltip', () => {
    const fixture = createRow();
    fixture.componentRef.setInput('room', { ...room, status: 'failed', rawStatus: 'ErrImagePull' });
    fixture.detectChanges();
    const status = fixture.debugElement.query(By.css('app-playroom-status-chip .status-chip'));
    expect((status.nativeElement as HTMLElement).textContent?.trim()).toBe('Failed');
    expect(status.nativeElement.querySelector('i').className).toBe('pi pi-exclamation-triangle');
    expect(status.injector.get(Tooltip).content).toBe(
      'Provisioning failed. Reported status: ErrImagePull',
    );
  });

  it('says Change image for an image pull failure and Edit for any other failure', () => {
    const fixture = createRow();
    const primary = () =>
      fixture.nativeElement.querySelector('.row-actions .card-primary-btn')?.textContent.trim();
    fixture.componentRef.setInput('room', { ...room, status: 'failed', rawStatus: 'ErrImagePull' });
    fixture.detectChanges();
    expect(primary()).toBe('Change image');
    fixture.componentRef.setInput('room', { ...room, status: 'failed', rawStatus: 'NotReady' });
    fixture.detectChanges();
    expect(primary()).toBe('Edit');
  });

  it('keeps Create similar in the menu of a failed room, with no extra button in the list', () => {
    const fixture = createRow();
    fixture.componentRef.setInput('room', { ...room, status: 'failed', rawStatus: 'ErrImagePull' });
    fixture.detectChanges();
    expect(fixture.componentInstance.menuItems().map((item) => item.label)).toContain(
      'Create similar',
    );
    expect(fixture.nativeElement.querySelector('.row-actions').textContent).not.toContain(
      'Create similar',
    );
  });

  it('keeps every port mapping in its own unbreakable item', () => {
    const fixture = createRow();
    fixture.componentRef.setInput(
      'room',
      listingToRoom(
        {
          Name: 'ports',
          Ports: [
            { Port: 3000, TargetPort: 3000 },
            { Port: 8080, TargetPort: 8080 },
            { Port: 80, TargetPort: 8081 },
          ],
        },
        'playhouse-platform-dev',
      ),
    );
    fixture.detectChanges();
    const mappings = [...fixture.nativeElement.querySelectorAll('.row-port-mapping')].map(
      (mapping) => (mapping as HTMLElement).textContent,
    );
    expect(mappings).toEqual(['3000,', '8080,', '80 → 8081']);
    expect(fixture.nativeElement.querySelector('.row-ports').textContent.trim()).toBe(
      '3000, 8080, 80 → 8081',
    );
  });

  it('shows the compact update chip beside the status chip', () => {
    const fixture = createRow();
    fixture.componentRef.setInput('room', { ...room, outdated: true });
    fixture.detectChanges();
    const cell = fixture.nativeElement.querySelector('.row-status-cell') as HTMLElement;
    expect(cell.querySelector('app-playroom-status-chip')).not.toBeNull();
    expect(cell.querySelector('.row-outdated')?.textContent?.trim()).toBe('Update available');
  });

  it('opens details by keyboard and at once on a single click', () => {
    const fixture = createRow();
    const open = vi.fn();
    fixture.componentInstance.openRoom.subscribe(open);
    const name = fixture.nativeElement.querySelector('.row-name') as HTMLElement;
    name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(open).toHaveBeenCalledExactlyOnceWith('demo');
    open.mockClear();
    name.click();
    expect(open).toHaveBeenCalledExactlyOnceWith('demo');
  });

  it('selects owned rooms with modifiers and checkbox, and keeps pins and actions separate', async () => {
    vi.useFakeTimers();
    const fixture = createRow();
    const component = fixture.componentInstance;
    const select = vi.fn();
    const open = vi.fn();
    const pin = vi.fn();
    const connect = vi.fn();
    component.selectRoom.subscribe(select);
    component.openRoom.subscribe(open);
    component.pinRoom.subscribe(pin);
    component.connectRoom.subscribe(connect);
    const name = fixture.nativeElement.querySelector('.row-name');
    name.dispatchEvent(new MouseEvent('click', { bubbles: true, metaKey: true }));
    expect(select).toHaveBeenLastCalledWith({ name: 'demo', shiftKey: false });
    fixture.componentRef.setInput('selectMode', true);
    fixture.detectChanges();
    const checkbox = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    checkbox.click();
    expect(select).toHaveBeenCalledTimes(2);
    fixture.nativeElement.querySelector('.row-pin').click();
    expect(pin).toHaveBeenCalledExactlyOnceWith('demo');
    fixture.nativeElement.querySelector('button[aria-label="Connect to playroom demo"]').click();
    expect(connect).toHaveBeenCalledExactlyOnceWith('demo');
    await vi.advanceTimersByTimeAsync(500);
    expect(open).not.toHaveBeenCalled();
    fixture.componentRef.setInput('currentUser', 'other');
    fixture.detectChanges();
    expect(checkbox.disabled).toBe(true);
    name.click();
    expect(select).toHaveBeenCalledTimes(2);
  });

  it('uses the same overflow actions as cards and disables actions while pending', () => {
    const fixture = createRow();
    expect(
      fixture.componentInstance
        .menuItems()
        .map((item) => item.label)
        .filter(Boolean),
    ).toEqual([
      'Open details',
      'Copy SSH command',
      'Connect with other options…',
      'Edit',
      'Create similar',
      'Delete',
    ]);
    fixture.componentRef.setInput('pendingOperation', 'Stopping');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain(
      'Stopping',
    );
    expect(
      fixture.nativeElement.querySelector('button[aria-label="More actions for playroom demo"]')
        .disabled,
    ).toBe(true);
    expect(
      fixture.nativeElement.querySelector('button[aria-label="Connect to playroom demo"]'),
    ).toBeNull();
  });
});
