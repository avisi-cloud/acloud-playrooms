import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EveningStopService } from '../../../core/services/evening-stop';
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

  beforeEach(() => {
    notices.set([]);
    busy.set(false);
    act.mockClear();
    dismiss.mockClear();
    TestBed.configureTestingModule({
      providers: [{ provide: EveningStopService, useValue: { notices, busy, act, dismiss } }],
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
});
