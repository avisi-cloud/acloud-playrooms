import { TestBed } from '@angular/core/testing';
import { Playroom } from '../../models';
import { RoomHoldDialogComponent } from './room-hold-dialog';

const room = {
  name: 'demo',
  status: 'ready',
  idleStop: {
    state: 'on',
    timeout: '1h',
    lastActivity: null,
    lastReason: '',
    holdUntil: null,
    stopsAt: null,
    stoppedAt: null,
  },
} as Playroom;

describe('RoomHoldDialogComponent', () => {
  function open(extra: Partial<Playroom> = {}) {
    const fixture = TestBed.createComponent(RoomHoldDialogComponent);
    fixture.componentRef.setInput('room', { ...room, ...extra });
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();
    return fixture;
  }
  const dialog = () => document.body.querySelector('.av-dialog') as HTMLElement;
  const buttons = (label: string) =>
    [...dialog().querySelectorAll('button')].filter(
      (button) => button.textContent?.trim() === label,
    );

  afterEach(() =>
    document.body.querySelectorAll('.p-dialog-mask').forEach((mask) => mask.remove()),
  );

  it('offers the four lengths, marks it alpha and starts on 4 hours', () => {
    open();
    const choices = [...dialog().querySelectorAll('.segmented button')];
    expect(choices.map((choice) => choice.textContent?.trim())).toEqual([
      '2 hours',
      '4 hours',
      '8 hours',
      'Until tomorrow (24h)',
    ]);
    expect(choices.map((choice) => choice.getAttribute('aria-pressed'))).toEqual([
      'false',
      'true',
      'false',
      'false',
    ]);
    expect(dialog().querySelector('.hold-alpha')?.textContent).toContain('Alpha');
  });

  it('sends the chosen length and closes', () => {
    const fixture = open();
    const confirmed = vi.fn();
    const visible = vi.fn();
    fixture.componentInstance.confirm.subscribe(confirmed);
    fixture.componentInstance.visibleChange.subscribe(visible);
    (dialog().querySelectorAll('.segmented button')[3] as HTMLButtonElement).click();
    fixture.detectChanges();
    buttons('Keep running')[0].click();
    expect(confirmed).toHaveBeenCalledExactlyOnceWith('24h');
    expect(visible).toHaveBeenCalledWith(false);
  });

  it('offers Stop keeping running only while a hold is active, and sends off', () => {
    const without = open();
    expect(buttons('Stop keeping running')).toHaveLength(0);
    without.destroy();
    document.body.querySelectorAll('.p-dialog-mask').forEach((mask) => mask.remove());

    const holdUntil = new Date(Date.now() + 60 * 60_000).toISOString();
    const fixture = open({
      idleStop: { ...room.idleStop!, holdUntil, stopsAt: holdUntil },
    });
    expect(dialog().querySelector('.hold-current')?.textContent).toContain('Kept running until');
    const confirmed = vi.fn();
    fixture.componentInstance.confirm.subscribe(confirmed);
    buttons('Stop keeping running')[0].click();
    expect(confirmed).toHaveBeenCalledExactlyOnceWith('off');
  });
});
