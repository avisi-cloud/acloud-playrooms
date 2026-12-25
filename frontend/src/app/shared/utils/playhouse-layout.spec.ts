import { describe, expect, it } from 'vitest';
import {
  describeLayout,
  describeLayoutNote,
  HTTP_PROXY_LAYOUT_BENEFIT,
  IDLE_REAPER_LAYOUT_BENEFIT,
  playhouseStopsIdleRooms,
  playhouseSupportsHttpProxy,
} from './playhouse-layout';

const layout = (LayoutStatus: string) => ({
  LayoutStatus,
  HTTPProxySupport: 'unknown',
  IdleStopSupport: 'unknown',
});

describe('describeLayout', () => {
  it('labels a current layout without offering an update', () => {
    expect(describeLayout(layout('current'))).toMatchObject({
      label: 'Up to date',
      opensUpdate: false,
    });
  });

  it('sends an outdated playhouse to the update', () => {
    expect(describeLayout(layout('outdated')).opensUpdate).toBe(true);
  });

  // update refuses a layout from a newer acloud, so the badge must not offer it.
  it('does not offer an update for a layout from a newer acloud', () => {
    expect(describeLayout(layout('newer')).opensUpdate).toBe(false);
  });

  it('shows an unread layout as unknown instead of guessing', () => {
    expect(describeLayout(layout('unknown')).label).toBe('Unknown');
  });

  it('keeps missing and unrecognised statuses unknown', () => {
    for (const playhouse of [layout(''), null, layout('future-status')]) {
      expect(describeLayout(playhouse)).toMatchObject({ label: 'Unknown', opensUpdate: false });
    }
  });
});

describe('layout update benefits', () => {
  const belowLayoutFive = {
    LayoutStatus: 'outdated',
    HTTPProxySupport: 'needs-layout-update',
    IdleStopSupport: 'needs-layout-update',
  };

  it('names the HTTP proxy and idle reaper for a layout that needs both', () => {
    const badge = describeLayout(belowLayoutFive);
    expect(badge.benefit).toBe(`${HTTP_PROXY_LAYOUT_BENEFIT}. ${IDLE_REAPER_LAYOUT_BENEFIT}`);
    expect(badge.hint).toContain(badge.benefit);
  });

  it('only names the idle reaper for a layout that already supports HTTP proxies', () => {
    const badge = describeLayout({ ...belowLayoutFive, HTTPProxySupport: 'supported' });
    expect(badge.benefit).toBe(IDLE_REAPER_LAYOUT_BENEFIT);
    expect(badge.hint).toContain(IDLE_REAPER_LAYOUT_BENEFIT);
  });

  it('omits benefits when feature support is unknown or no update is offered', () => {
    expect(describeLayout(layout('outdated')).benefit).toBe('');
    for (const LayoutStatus of ['current', 'newer', 'unknown']) {
      expect(describeLayout({ ...belowLayoutFive, LayoutStatus }).benefit).toBe('');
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

describe('describeLayoutNote', () => {
  it('names the reason an outdated layout should be updated', () => {
    expect(
      describeLayoutNote({
        LayoutStatus: 'outdated',
        HTTPProxySupport: 'needs-layout-update',
        IdleStopSupport: 'supported',
      }),
    ).toEqual({
      title: 'Layout update available',
      text: `${HTTP_PROXY_LAYOUT_BENEFIT}.`,
    });
  });

  it('still says an update is available when no reason is reported', () => {
    expect(describeLayoutNote(layout('outdated'))?.title).toBe('Layout update available');
  });

  it('warns about a layout from a newer acloud', () => {
    expect(describeLayoutNote(layout('newer'))?.title).toBe('Needs newer acloud');
  });

  it('says nothing about a current or unknown layout', () => {
    expect(describeLayoutNote(layout('current'))).toBeNull();
    expect(describeLayoutNote(layout('unknown'))).toBeNull();
    expect(describeLayoutNote(null)).toBeNull();
  });
});
