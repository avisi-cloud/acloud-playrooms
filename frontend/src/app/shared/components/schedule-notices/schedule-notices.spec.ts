import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EveningStopService } from '../../../core/services/evening-stop';
import { IdleStopNotice, IdleStopWarningService } from '../../../core/services/idle-stop-warning';
import { ScheduleEvent } from '../../../core/services/wails-api';
import { ScheduleNoticesComponent } from './schedule-notices';

describe('ScheduleNoticesComponent', () => {
  const warning: ScheduleEvent = {
    ID: 'w1',
    Kind: 'warning',
    Title: 'Stopping at 18:00',
    Rooms: [],
  };
  const missed: ScheduleEvent = {
    ID: 'm1',
    Kind: 'missed',
    Title: 'Missed stop last night',
    Rooms: [],
  };
  const notices = signal<ScheduleEvent[]>([]);
  const busy = signal(false);
  const act = vi.fn();
  const dismiss = vi.fn((id: string) => notices.update((all) => all.filter((n) => n.ID !== id)));

  const idleNotices = signal<IdleStopNotice[]>([]);
  const idleBusy = signal(false);
  const keepRunning = vi.fn();
  const start = vi.fn();
  const connect = vi.fn();
  const idleDismiss = vi.fn((id: string) =>
    idleNotices.update((all) => all.filter((n) => n.id !== id)),
  );
  const idleWarning: IdleStopNotice = {
    id: 'warning:ph/my-room:t',
    kind: 'warning',
    at: 't',
    name: 'my-room',
    playhouse: 'ph',
    title: 'my-room stops at 14:30 if it stays idle',
  };
  const idleStopped: IdleStopNotice = {
    ...idleWarning,
    id: 'stopped:ph/my-room:t',
    kind: 'stopped',
    title: 'my-room was stopped for being idle at 14:30',
  };

  beforeEach(() => {
    idleNotices.set([]);
    idleBusy.set(false);
    keepRunning.mockClear();
    start.mockClear();
    connect.mockClear();
    idleDismiss.mockClear();
    notices.set([]);
    busy.set(false);
    act.mockClear();
    dismiss.mockClear();
    TestBed.configureTestingModule({
      providers: [
        { provide: EveningStopService, useValue: { notices, busy, act, dismiss } },
        {
          provide: IdleStopWarningService,
          useValue: {
            notices: idleNotices,
            busy: idleBusy,
            keepRunning,
            start,
            connect,
            dismiss: idleDismiss,
          },
        },
      ],
    });
  });

  function render() {
    const fixture = TestBed.createComponent(ScheduleNoticesComponent);
    fixture.detectChanges();
    return fixture;
  }
  const labels = (root: HTMLElement) =>
    Array.from(root.querySelectorAll('button')).map((button) => button.textContent?.trim());
  const button = (root: HTMLElement, label: string) =>
    Array.from(root.querySelectorAll('button')).find((b) => b.textContent?.trim() === label)!;

  it('offers Snooze, Keep running and Dismiss on a warning and wires each to its id', () => {
    notices.set([warning]);
    const root = render().nativeElement as HTMLElement;
    expect(labels(root)).toEqual(['Snooze 1 hour', 'Keep running tonight', 'Dismiss']);
    button(root, 'Snooze 1 hour').click();
    button(root, 'Keep running tonight').click();
    button(root, 'Dismiss').click();
    expect(act).toHaveBeenNthCalledWith(1, 'w1', 'snooze');
    expect(act).toHaveBeenNthCalledWith(2, 'w1', 'keep-tonight');
    expect(dismiss).toHaveBeenCalledWith('w1');
  });

  it('offers Stop and Dismiss on a missed stop', () => {
    notices.set([missed]);
    const root = render().nativeElement as HTMLElement;
    expect(labels(root)).toEqual(['Stop', 'Dismiss']);
    button(root, 'Stop').click();
    expect(act).toHaveBeenCalledWith('m1', 'stop');
  });

  it('disables the action buttons but not Dismiss while busy', () => {
    notices.set([warning]);
    busy.set(true);
    const root = render().nativeElement as HTMLElement;
    expect(button(root, 'Snooze 1 hour').disabled).toBe(true);
    expect(button(root, 'Keep running tonight').disabled).toBe(true);
    expect(button(root, 'Dismiss').disabled).toBe(false);
    button(root, 'Snooze 1 hour').click();
    expect(act).not.toHaveBeenCalled();
  });

  it('gives each notice its own accessible name', () => {
    notices.set([warning, missed]);
    const sections = Array.from(
      (render().nativeElement as HTMLElement).querySelectorAll('section[role="status"]'),
    );
    const names = sections.map((section) => section.getAttribute('aria-label'));
    expect(names).toEqual([
      'Playroom reminder: Stopping at 18:00',
      'Playroom reminder: Missed stop last night',
    ]);
  });

  it('removes a dismissed notice and moves focus to the next one instead of the page body', async () => {
    notices.set([warning, missed]);
    const fixture = render();
    const root = fixture.nativeElement as HTMLElement;
    document.body.appendChild(root);
    button(root, 'Dismiss').click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(root.querySelectorAll('section').length).toBe(1);
    expect(root.textContent).not.toContain('Stopping at 18:00');
    expect(document.activeElement).toBe(root.querySelector('section'));
    root.remove();
  });

  it('offers Keep running 2 hours and Dismiss on an idle stop warning', () => {
    idleNotices.set([idleWarning]);
    const root = render().nativeElement as HTMLElement;
    expect(labels(root)).toEqual(['Keep running 2 hours', 'Dismiss']);
    expect(root.querySelector('section')?.getAttribute('aria-label')).toBe(
      'Playroom notice: my-room stops at 14:30 if it stays idle',
    );
    button(root, 'Keep running 2 hours').click();
    expect(keepRunning).toHaveBeenCalledWith(idleWarning);
    button(root, 'Dismiss').click();
    expect(idleDismiss).toHaveBeenCalledWith(idleWarning.id);
  });

  it('offers Start and Connect after acloud stopped a room for being idle', () => {
    idleNotices.set([idleStopped]);
    const root = render().nativeElement as HTMLElement;
    expect(labels(root)).toEqual(['Start', 'Connect', 'Dismiss']);
    button(root, 'Start').click();
    button(root, 'Connect').click();
    expect(start).toHaveBeenCalledWith(idleStopped);
    expect(connect).toHaveBeenCalledWith(idleStopped);
  });

  it('disables Keep running while it runs', () => {
    idleNotices.set([idleWarning]);
    idleBusy.set(true);
    const root = render().nativeElement as HTMLElement;
    expect(button(root, 'Keep running 2 hours').disabled).toBe(true);
    expect(button(root, 'Dismiss').disabled).toBe(false);
  });
});
