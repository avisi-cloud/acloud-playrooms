import type { HTTPProxySupport, IdleStopSupport, PlayhouseEntry } from '../models/playhouse';

/** What the update to layout 5 brings, said wherever an outdated layout is shown. */
export const HTTP_PROXY_LAYOUT_BENEFIT = 'Needed for HTTP proxies on playrooms';
export const IDLE_REAPER_LAYOUT_BENEFIT = 'Layout 6 adds the idle reaper';

export interface LayoutBadge {
  label: string;
  severity: 'success' | 'info' | 'warn' | 'secondary';
  hint: string;
  /** Whether `playhouse update` is the way out, so the badge can open the drawer. */
  opensUpdate: boolean;
  /** What the update brings, empty when there is no update to offer. */
  benefit: string;
}

export function describeLayout(
  playhouse: Pick<PlayhouseEntry, 'LayoutStatus' | 'HTTPProxySupport' | 'IdleStopSupport'> | null,
): LayoutBadge {
  switch (playhouse?.LayoutStatus) {
    case 'current':
      return {
        label: 'Up to date',
        severity: 'success',
        hint: 'The playhouse layout matches this acloud.',
        opensUpdate: false,
        benefit: '',
      };
    case 'outdated': {
      const benefit = [
        playhouseSupportsHttpProxy(playhouse) === false ? HTTP_PROXY_LAYOUT_BENEFIT : '',
        playhouseStopsIdleRooms(playhouse) === false ? IDLE_REAPER_LAYOUT_BENEFIT : '',
      ]
        .filter(Boolean)
        .join('. ');
      return {
        label: 'Update available',
        severity: 'info',
        hint: [
          'This acloud ships a newer playhouse layout',
          benefit,
          'Edit the playhouse and choose Bring up to date.',
        ]
          .filter(Boolean)
          .join('. '),
        opensUpdate: true,
        benefit,
      };
    }
    case 'newer':
      return {
        label: 'Needs newer acloud',
        severity: 'warn',
        hint: 'A newer acloud last updated this playhouse. Upgrade acloud before you edit it.',
        opensUpdate: false,
        benefit: '',
      };
    default:
      return {
        label: 'Unknown',
        severity: 'secondary',
        hint: 'acloud could not read which layout this playhouse is on.',
        opensUpdate: false,
        benefit: '',
      };
  }
}

/** A line for the page that sits next to an outdated or too new layout; null when the layout needs no word. */
export interface LayoutNote {
  title: string;
  text: string;
}

export function describeLayoutNote(
  playhouse: Pick<PlayhouseEntry, 'LayoutStatus' | 'HTTPProxySupport' | 'IdleStopSupport'> | null,
): LayoutNote | null {
  const layout = describeLayout(playhouse);
  if (layout.opensUpdate) {
    return {
      title: 'Layout update available',
      text: layout.benefit
        ? `${layout.benefit}.`
        : 'This acloud ships a newer playhouse layout.',
    };
  }
  if (layout.label === 'Needs newer acloud') {
    return { title: layout.label, text: layout.hint };
  }
  return null;
}

const HTTP_PROXY_SUPPORTS: readonly HTTPProxySupport[] = [
  'supported',
  'needs-layout-update',
  'unknown',
];

/**
 * Whether this playhouse can run a proxied playroom: true, false, or null while its
 * layout is not reported. The create and edit proxy screens gate on this, and on the
 * acloud feature, which is a separate question.
 */
export function playhouseSupportsHttpProxy(playhouse: {
  HTTPProxySupport: string;
}): boolean | null {
  const support = HTTP_PROXY_SUPPORTS.find((known) => known === playhouse.HTTPProxySupport);
  if (support === 'supported') return true;
  if (support === 'needs-layout-update') return false;
  return null;
}

/** For a screen that hides its proxy fields: the way out, a link to the update drawer. */
export const HTTP_PROXY_NEEDS_LAYOUT_UPDATE_HINT =
  'Update this playhouse first: its layout is too old for an HTTP proxy.';

const IDLE_STOP_SUPPORTS: readonly IdleStopSupport[] = [
  'supported',
  'needs-layout-update',
  'unknown',
];

/**
 * Whether this playhouse's layout stops idle playrooms: true, false, or null while its
 * layout is not reported. It is a separate question from the acloud feature.
 */
export function playhouseStopsIdleRooms(playhouse: { IdleStopSupport: string }): boolean | null {
  const support = IDLE_STOP_SUPPORTS.find((known) => known === playhouse.IdleStopSupport);
  if (support === 'supported') return true;
  if (support === 'needs-layout-update') return false;
  return null;
}
