import { listingToRoom } from './playroom-mappers';
import { describePlayroomUsage } from './playroom-usage';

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
