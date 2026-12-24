import { describe, expect, it } from 'vitest';
import {
  describeLayout,
  HTTP_PROXY_LAYOUT_BENEFIT,
  playhouseStopsIdleRooms,
  playhouseSupportsHttpProxy,
} from './playhouse-layout';

describe('describeLayout', () => {
  it('labels a current layout without offering an update', () => {
    expect(describeLayout('current')).toMatchObject({ label: 'Up to date', opensUpdate: false });
  });

  it('sends an outdated playhouse to the update', () => {
    expect(describeLayout('outdated')?.opensUpdate).toBe(true);
  });

  // update refuses a layout from a newer acloud, so the badge must not offer it.
  it('does not offer an update for a layout from a newer acloud', () => {
    expect(describeLayout('newer')?.opensUpdate).toBe(false);
  });

  it('shows an unread layout as unknown instead of guessing', () => {
    expect(describeLayout('unknown').label).toBe('Unknown');
  });

  it('keeps missing and unrecognised statuses unknown', () => {
    for (const status of ['', undefined, 'future-status']) {
      expect(describeLayout(status)).toMatchObject({ label: 'Unknown', opensUpdate: false });
    }
  });
});

describe('the HTTP proxy benefit of the layout update', () => {
  it('names what an outdated layout is missing, and only for an outdated one', () => {
    expect(describeLayout('outdated').benefit).toBe('Needed for HTTP proxies on playrooms');
    expect(describeLayout('outdated').hint).toContain(HTTP_PROXY_LAYOUT_BENEFIT);
    for (const status of ['current', 'newer', 'unknown', undefined]) {
      expect(describeLayout(status).benefit).toBe('');
    }
  });
});

describe('playhouseSupportsHttpProxy', () => {
  it.each([
    ['supported', true],
    ['needs-layout-update', false],
    ['unknown', null],
    ['', null],
    ['something-new', null],
  ])('reads %s as %s', (support, expected) => {
    expect(playhouseSupportsHttpProxy({ HTTPProxySupport: support })).toBe(expected);
  });
});

describe('playhouseStopsIdleRooms', () => {
  it.each([
    ['supported', true],
    ['needs-layout-update', false],
    ['unknown', null],
    ['', null],
    ['something-new', null],
  ])('reads %s as %s', (support, expected) => {
    expect(playhouseStopsIdleRooms({ IdleStopSupport: support })).toBe(expected);
  });
});
