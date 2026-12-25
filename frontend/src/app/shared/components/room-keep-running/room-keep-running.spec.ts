import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { Playroom } from '../../models/playroom';
import { RoomKeepRunningComponent } from './room-keep-running';

const now = Date.parse('2026-12-24T12:00:00Z');
const idleStop = { state: 'on', holdUntil: null } as unknown as Playroom['idleStop'];
const room = { name: 'demo', status: 'ready', idleStop } as Playroom;
const available = { Available: true, Hint: '' };

function render(inputs: { room?: Playroom; support?: unknown; busy?: boolean } = {}) {
  const fixture = TestBed.createComponent(RoomKeepRunningComponent);
  fixture.componentRef.setInput('room', inputs.room ?? room);
  fixture.componentRef.setInput('support', 'support' in inputs ? inputs.support : available);
  fixture.componentRef.setInput('now', now);
  fixture.componentRef.setInput('busy', inputs.busy ?? false);
  fixture.detectChanges();
  return fixture;
}
const button = (fixture: ReturnType<typeof render>) =>
  fixture.nativeElement.querySelector('button.p-button') as HTMLButtonElement | null;

describe('Keep running on the details page', () => {
  it('opens the choice when it is clicked', () => {
    const fixture = render();
    const choose = vi.fn();
    fixture.componentInstance.choose.subscribe(choose);
    expect(button(fixture)?.textContent).toContain('Keep running…');
    button(fixture)?.click();
    expect(choose).toHaveBeenCalledOnce();
  });

  it('says until when the room is held', () => {
    const held = {
      ...room,
      idleStop: { state: 'on', holdUntil: new Date(now + 2 * 3_600_000).toISOString() },
    } as Playroom;
    expect(button(render({ room: held }))?.textContent).toContain('Kept running until');
  });

  it('is not shown for a room that is not running, or before acloud features are known', () => {
    expect(
      render({ room: { ...room, status: 'stopped' } as Playroom }).nativeElement.innerHTML,
    ).not.toContain('button');
    expect(render({ support: null }).nativeElement.querySelector('button')).toBeNull();
  });

  it('is not shown when the room reports no idle stop', () => {
    expect(
      render({ room: { ...room, idleStop: null } as Playroom }).nativeElement.querySelector(
        'button',
      ),
    ).toBeNull();
  });

  it('is disabled while another command runs, and says why when acloud is too old', () => {
    expect(button(render({ busy: true }))?.disabled).toBe(true);
    const old = render({ support: { Available: false, Hint: 'Needs acloud 0.42 or newer.' } });
    expect(button(old)?.disabled).toBe(true);
    expect(old.nativeElement.textContent).toContain('Needs acloud 0.42 or newer.');
  });

  it('describes the hold, and that it is alpha, with the ⓘ', () => {
    const text = render().nativeElement.textContent as string;
    expect(text).toContain('stopping for being idle');
    expect(text).toContain('alpha');
  });
});
