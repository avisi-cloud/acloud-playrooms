import { Playroom, TailscaleUse } from '../models';
import { hasTailnetHost } from './playroom-display';

/**
 * The listing does not report exposure, so a reported `.ts.net` host is the
 * only proof; rooms without any host leave it not reported.
 */
export function tailscaleUseInPlayhouse(
  playhouse: string,
  roomsLoadedFor: string | null,
  rooms: Playroom[],
): TailscaleUse {
  if (!playhouse || roomsLoadedFor !== playhouse) return 'not-reported';
  if (rooms.some(hasTailnetHost)) return 'used';
  return rooms.some((room) => room.host) ? 'not-used' : 'not-reported';
}
