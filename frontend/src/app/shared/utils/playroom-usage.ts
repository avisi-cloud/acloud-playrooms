import { Playroom } from '../models/playroom';
import { parseResourceQuantity } from './requested-resources';

const GIB = 1024 ** 3;

function formatAmount(value: number): string {
  if (value > 0 && value < 0.01) return '<0.01';
  return String(Number(value.toFixed(2)));
}

export interface UsageMeasurement {
  /** The exact value, for example `0.12 / 4 cores`, or `1.1 GiB` without a limit. */
  text: string;
  /** Used / capacity, capped at 1 for drawing. Null unless both are known and capacity is above 0. */
  usedFraction: number | null;
}

function measureUsage(
  used: string | undefined,
  limit: string,
  divisor: number,
  unit: 'cores' | 'GiB',
): UsageMeasurement | null {
  const usage = parseResourceQuantity(used ?? '');
  if (usage === null) return null;

  const amount = formatAmount(usage / divisor);
  const capacity = parseResourceQuantity(limit);
  if (capacity === null) return { text: `${amount} ${unit}`, usedFraction: null };
  return {
    text: `${amount} / ${formatAmount(capacity / divisor)} ${unit}`,
    usedFraction: capacity > 0 ? Math.min(usage / capacity, 1) : null,
  };
}

/** Live usage per metric: the exact text and, when it can be drawn, the used fraction. */
export function measurePlayroomUsage(room: Playroom) {
  if (room.status === 'stopped') return { cpu: null, memory: null, disk: null };
  return {
    cpu: measureUsage(room.cpuUsed, room.cpuLim, 1, 'cores'),
    memory: measureUsage(room.memUsed, room.memLim, GIB, 'GiB'),
    disk: measureUsage(room.diskUsed, room.disk, GIB, 'GiB'),
  };
}

export function describePlayroomUsage(room: Playroom) {
  const { cpu, memory, disk } = measurePlayroomUsage(room);
  return { cpu: cpu?.text ?? null, memory: memory?.text ?? null, disk: disk?.text ?? null };
}
