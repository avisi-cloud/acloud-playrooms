import { describe, expect, it } from 'vitest';
import { listingToRoom } from '../../shared/utils/playroom-mappers';
import {
  allFeaturesAvailable,
  dummyPlayhouses,
  dummyRoomsForPreview,
  featuresNeedingAcloud042,
} from './fixtures';

describe('idle stop in the dummy data', () => {
  const rooms = Object.values(dummyRoomsForPreview(null))
    .flat()
    .map((listing) => listingToRoom(listing, 'ph'));
  const idleOf = (name: string) => rooms.find((room) => room.name === name)?.idleStop;

  it('has a room that stops in 40 minutes', () => {
    const idle = idleOf('api-development');
    expect(idle?.state).toBe('on');
    const minutes = (Date.parse(idle?.stopsAt ?? '') - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(39);
    expect(minutes).toBeLessThanOrEqual(40);
  });

  it('has a room on hold, which stops when the hold ends', () => {
    const idle = idleOf('frontend-redesign');
    expect(idle?.state).toBe('on');
    expect(idle?.holdUntil).not.toBeNull();
    expect(idle?.stopsAt).toBe(idle?.holdUntil);
  });

  it('has a room with idle stop off, one that never reported, and one that is unknown', () => {
    expect(idleOf('integration-tests')?.state).toBe('off');
    expect(idleOf('workspace-with-a-long-name-for-layout-experiments')?.state).toBe('no-reporter');
    expect(idleOf('failed-image-build')?.state).toBe('unknown');
  });

  it('has a running room with idle stop off, which the card can say so for', () => {
    const room = rooms.find((candidate) => candidate.name === 'design-system');
    expect(room?.status).toBe('ready');
    expect(room?.idleStop?.state).toBe('off');
  });

  it('has a room that was stopped for being idle', () => {
    const idle = idleOf('review-payments');
    expect(idle?.stoppedAt).not.toBeNull();
    expect(idle?.stopsAt).toBeNull();
  });

  it('has rooms from an acloud that reports no idle stop', () => {
    expect(rooms.some((room) => room.idleStop === null)).toBe(true);
  });

  it('gates idle stop on the playhouse layout and on the acloud version', () => {
    const entries = Object.values(dummyPlayhouses).flat();
    expect(entries.some((entry) => entry.IdleStopSupport === 'supported')).toBe(true);
    expect(entries.some((entry) => entry.IdleStopSupport === 'needs-layout-update')).toBe(true);
    expect(entries.find((entry) => entry.LayoutVersion === 5)).toMatchObject({
      LayoutStatus: 'outdated',
      HTTPProxySupport: 'supported',
      IdleStopSupport: 'needs-layout-update',
    });
    expect(allFeaturesAvailable.IdleStop.Available).toBe(true);
    expect(featuresNeedingAcloud042.IdleStop.Available).toBe(false);
  });
});
