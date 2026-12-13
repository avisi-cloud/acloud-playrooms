import { Playroom } from '../models/playroom';
import { parseResourceQuantity } from './requested-resources';

const GIB = 1024 ** 3;

function formatAmount(value: number): string {
  if (value > 0 && value < 0.01) return '<0.01';
  return String(Number(value.toFixed(2)));
}

/** From this used fraction on, a metric is shown as almost full. */
export const ALMOST_FULL_FRACTION = 0.8;

export type QuantityUnit = 'cores' | 'GiB';

const QUANTITY_DIVISORS: Record<QuantityUnit, number> = { cores: 1, GiB: GIB };

/** One unit style per metric: a reported quantity like `2Gi` or `250m` as `2 GiB` or `0.25 cores`. */
export function formatQuantity(quantity: string, unit: QuantityUnit): string | null {
  const value = parseResourceQuantity(quantity);
  return value === null ? null : `${formatAmount(value / QUANTITY_DIVISORS[unit])} ${unit}`;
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
  unit: QuantityUnit,
): UsageMeasurement | null {
  const divisor = QUANTITY_DIVISORS[unit];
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
    cpu: measureUsage(room.cpuUsed, room.cpuLim, 'cores'),
    memory: measureUsage(room.memUsed, room.memLim, 'GiB'),
    disk: measureUsage(room.diskUsed, room.disk, 'GiB'),
  };
}

export function describePlayroomUsage(room: Playroom) {
  const { cpu, memory, disk } = measurePlayroomUsage(room);
  return { cpu: cpu?.text ?? null, memory: memory?.text ?? null, disk: disk?.text ?? null };
}
