import { Playroom } from '../models/playroom';
import { parseResourceQuantity } from './requested-resources';

const GIB = 1024 ** 3;

function formatAmount(value: number): string {
  if (value > 0 && value < 0.01) return '<0.01';
  return String(Number(value.toFixed(2)));
}

function describeUsage(
  used: string | undefined,
  limit: string,
  divisor: number,
  unit: 'cores' | 'GiB',
): string | null {
  const usage = parseResourceQuantity(used ?? '');
  if (usage === null) return null;

  const amount = formatAmount(usage / divisor);
  const capacity = parseResourceQuantity(limit);
  if (capacity === null) return `${amount} ${unit}`;
  return `${amount} / ${formatAmount(capacity / divisor)} ${unit}`;
}

export function describePlayroomUsage(room: Playroom) {
  if (room.status === 'stopped') return { cpu: null, memory: null, disk: null };
  return {
    cpu: describeUsage(room.cpuUsed, room.cpuLim, 1, 'cores'),
    memory: describeUsage(room.memUsed, room.memLim, GIB, 'GiB'),
    disk: describeUsage(room.diskUsed, room.disk, GIB, 'GiB'),
  };
}
