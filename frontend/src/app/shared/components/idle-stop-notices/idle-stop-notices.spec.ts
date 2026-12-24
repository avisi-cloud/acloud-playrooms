import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { IdleStopNotice, IdleStopWarningService } from '../../../core/services/idle-stop-warning';
import { IdleStopNoticesComponent } from './idle-stop-notices';

describe('IdleStopNoticesComponent', () => {
  const notices = signal<IdleStopNotice[]>([]);
  const busy = signal(false);
  const keepRunning = vi.fn();
  const start = vi.fn();
  const connect = vi.fn();
  const dismiss = vi.fn((id: string) => notices.update((all) => all.filter((n) => n.id !== id)));
  const warning: IdleStopNotice = {
    id: 'warning:ph/my-room:t',
    kind: 'warning',
    at: 't',
    name: 'my-room',
    playhouse: 'ph',
    title: 'my-room stops at 14:30 if it stays idle',
  };
  const stopped: IdleStopNotice = {
    ...warning,
    id: 'stopped:ph/my-room:t',
    kind: 'stopped',
    title: 'my-room was stopped for being idle at 14:30',
  };

  beforeEach(() => {
    notices.set([]);
    busy.set(false);
    keepRunning.mockClear();
    start.mockClear();
    connect.mockClear();
    dismiss.mockClear();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: IdleStopWarningService,
          useValue: { notices, busy, keepRunning, start, connect, dismiss },
        },
      ],
    });
  });

  function render() {
    const fixture = TestBed.createComponent(IdleStopNoticesComponent);
    fixture.detectChanges();
    return fixture;
  }
  const labels = (root: HTMLElement) =>
    Array.from(root.querySelectorAll('button')).map((button) => button.textContent?.trim());
  const button = (root: HTMLElement, label: string) =>
    Array.from(root.querySelectorAll('button')).find((b) => b.textContent?.trim() === label)!;

  it('offers Keep running 2 hours and Dismiss on an idle stop warning', () => {
    notices.set([warning]);
    const root = render().nativeElement as HTMLElement;
    expect(labels(root)).toEqual(['Keep running 2 hours', 'Dismiss']);
    button(root, 'Keep running 2 hours').click();
    expect(keepRunning).toHaveBeenCalledWith(warning);
    button(root, 'Dismiss').click();
    expect(dismiss).toHaveBeenCalledWith(warning.id);
  });

  it('offers Start and Connect after acloud stopped a room for being idle', () => {
    notices.set([stopped]);
    const root = render().nativeElement as HTMLElement;
    expect(labels(root)).toEqual(['Start', 'Connect', 'Dismiss']);
    button(root, 'Start').click();
    button(root, 'Connect').click();
    expect(start).toHaveBeenCalledWith(stopped);
    expect(connect).toHaveBeenCalledWith(stopped);
  });

  it('disables the actions but not Dismiss while one runs', () => {
    notices.set([warning]);
    busy.set(true);
    const root = render().nativeElement as HTMLElement;
    expect(button(root, 'Keep running 2 hours').disabled).toBe(true);
    expect(button(root, 'Dismiss').disabled).toBe(false);
    button(root, 'Keep running 2 hours').click();
    expect(keepRunning).not.toHaveBeenCalled();
  });

  it('gives each notice its own accessible name', () => {
    notices.set([warning, stopped]);
    const sections = Array.from(
      (render().nativeElement as HTMLElement).querySelectorAll('section[role="status"]'),
    );
    expect(sections.map((section) => section.getAttribute('aria-label'))).toEqual([
      'Playroom notice: my-room stops at 14:30 if it stays idle',
      'Playroom notice: my-room was stopped for being idle at 14:30',
    ]);
  });

  it('removes a dismissed notice and moves focus to the next one instead of the page body', async () => {
    notices.set([warning, stopped]);
    const fixture = render();
    const root = fixture.nativeElement as HTMLElement;
    document.body.appendChild(root);
    button(root, 'Dismiss').click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(root.querySelectorAll('section').length).toBe(1);
    expect(root.textContent).not.toContain('stops at 14:30');
    expect(document.activeElement).toBe(root.querySelector('section'));
    root.remove();
  });
});
