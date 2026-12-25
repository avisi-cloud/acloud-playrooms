/** The step shown for acloud's wait on a room's HTTP proxy, whose pod can need a new node. */
export const HTTP_PROXY_WAIT_STEP = 'Waiting for the HTTP proxy (may start a new node)';

// acloud: `⏳ Waiting for the HTTP proxy of playroom "<name>" to become ready (timeout 6m0s)....`
const HTTP_PROXY_WAIT_LINE = /Waiting for the HTTP proxy of playroom "[^"]+" to become ready/;

/**
 * The step an acloud output line announces, or null for a line that announces
 * none. Only steps worth explaining are recognised; everything else stays in the log.
 */
export function describeProgressStep(line: string): string | null {
  return HTTP_PROXY_WAIT_LINE.test(line) ? HTTP_PROXY_WAIT_STEP : null;
}
