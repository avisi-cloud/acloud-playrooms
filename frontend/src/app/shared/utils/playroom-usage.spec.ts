import { listingToRoom } from './playroom-mappers';
import { describePlayroomUsage, formatQuantity, measurePlayroomUsage } from './playroom-usage';

describe('measurePlayroomUsage', () => {
  it('returns a fraction when both used and limit are reported', () => {
    const room = listingToRoom(
      {
        CPUUsed: '1000m',
        CPULimit: '4',
        MemUsed: '1Gi',
        MemLimit: '4Gi',
        DiskUsed: '5Gi',
        DiskSize: '20Gi',
      },
      'ph',
    );
    expect(measurePlayroomUsage(room)).toEqual({
      cpu: { text: '1 / 4 cores', usedFraction: 0.25 },
      memory: { text: '1 / 4 GiB', usedFraction: 0.25 },
      disk: { text: '5 / 20 GiB', usedFraction: 0.25 },
    });
  });

  it('has no fraction without a limit or with a zero limit, and no value without usage', () => {
    const room = listingToRoom({ CPUUsed: '1', CPULimit: '', MemUsed: '1Gi', MemLimit: '0' }, 'ph');
    const usage = measurePlayroomUsage(room);
    expect(usage.cpu).toEqual({ text: '1 cores', usedFraction: null });
    expect(usage.memory?.usedFraction).toBeNull();
    expect(usage.disk).toBeNull();
  });

  it('keeps an explicit zero as a real zero fraction', () => {
    const room = listingToRoom({ CPUUsed: '0', CPULimit: '4' }, 'ph');
    expect(measurePlayroomUsage(room).cpu?.usedFraction).toBe(0);
  });

  it('caps usage above the limit at 1 and shows nothing for stopped rooms', () => {
    const over = listingToRoom({ DiskUsed: '21Gi', DiskSize: '20Gi' }, 'ph');
    expect(measurePlayroomUsage(over).disk).toEqual({ text: '21 / 20 GiB', usedFraction: 1 });
    const stopped = listingToRoom({ Status: 'Stopped', CPUUsed: '1', CPULimit: '4' }, 'ph');
    expect(measurePlayroomUsage(stopped)).toEqual({ cpu: null, memory: null, disk: null });
  });
});

describe('describePlayroomUsage', () => {
  it('converts usage and limits to matching units', () => {
    const room = listingToRoom(
      {
        CPUUsed: '120m',
        CPULimit: '4000m',
        MemUsed: '1126Mi',
        MemLimit: '4Gi',
        DiskUsed: '3.2Gi',
        DiskSize: '20480Mi',
      },
      'ph',
    );

    expect(describePlayroomUsage(room)).toEqual({
      cpu: '0.12 / 4 cores',
      memory: '1.1 / 4 GiB',
      disk: '3.2 / 20 GiB',
    });
  });

  it('shows explicit zero and preserves usage without a limit', () => {
    const room = listingToRoom(
      { CPUUsed: '0', CPULimit: 'none', MemUsed: '1Gi', MemLimit: 'unreadable', DiskUsed: '1Mi' },
      'ph',
    );

    expect(describePlayroomUsage(room)).toEqual({
      cpu: '0 cores',
      memory: '1 GiB',
      disk: '<0.01 GiB',
    });
  });

  it('keeps usage above the limit visible', () => {
    const room = listingToRoom({ DiskUsed: '21Gi', DiskSize: '20Gi' }, 'ph');
    expect(describePlayroomUsage(room).disk).toBe('21 / 20 GiB');
  });

  it('treats omitted, empty and unreadable usage as unknown', () => {
    const room = listingToRoom(
      { CPULimit: '4', MemUsed: '', MemLimit: '4Gi', DiskUsed: 'unreadable', DiskSize: '20Gi' },
      'ph',
    );
    expect(describePlayroomUsage(room)).toEqual({ cpu: null, memory: null, disk: null });
  });

  it('hides stale usage when the room stops', () => {
    const room = listingToRoom(
      { Status: 'Stopped', CPUUsed: '120m', MemUsed: '1Gi', DiskUsed: '2Gi' },
      'ph',
    );
    expect(describePlayroomUsage(room)).toEqual({ cpu: null, memory: null, disk: null });
  });
});

describe('formatQuantity', () => {
  it.each([
    ['2Gi', 'GiB', '2 GiB'],
    ['512Mi', 'GiB', '0.5 GiB'],
    ['4294967296', 'GiB', '4 GiB'],
    ['250m', 'cores', '0.25 cores'],
    ['4', 'cores', '4 cores'],
    ['', 'cores', null],
    ['none', 'GiB', null],
    ['broken', 'GiB', null],
  ] as const)('writes %s as %s in %s', (quantity, unit, expected) => {
    expect(formatQuantity(quantity, unit)).toBe(expected);
  });
});
