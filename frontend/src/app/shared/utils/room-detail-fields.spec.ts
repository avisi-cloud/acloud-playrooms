import { Playroom } from '../models';
import { listingToRoom } from './playroom-mappers';
import {
  describeHomeFolderSize,
  describeResourceReservations,
  FoldableDetailField,
  unreportedDetailFields,
} from './room-detail-fields';

describe('unreportedDetailFields', () => {
  const reportedRoom: Playroom = listingToRoom(
    {
      Name: 'demo',
      Owner: 'sam@example.test',
      Status: 'Ready',
      CreatedAt: '2026-10-23T09:00:00Z',
      SSHHost: 'demo.example.test',
      Image: 'opencode',
      CPURequest: '250m',
      CPULimit: '4',
      CPUUsed: '120m',
      MemRequest: '2Gi',
      MemLimit: '4Gi',
      MemUsed: '1Gi',
      DiskSize: '20Gi',
      DiskUsed: '3Gi',
      DiskType: 'persistent',
      System: 'read-only',
      CapabilityProfile: 'minimal',
      CapabilityAdditions: [],
      Ports: [],
    },
    'ph',
  );

  it('returns nothing for a room with every value reported', () => {
    expect(unreportedDetailFields(reportedRoom)).toEqual([]);
  });

  it('counts reported "none" values and empty ports as reported', () => {
    expect(
      unreportedDetailFields({ ...reportedRoom, cpuReq: 'none', memLim: 'none', ports: '' }),
    ).toEqual([]);
  });

  it.each<[FoldableDetailField, Partial<Playroom>]>([
    ['image', { image: '' }],
    ['cpu', { cpuReq: '', cpuLim: '', cpuUsed: '' }],
    ['memory', { memReq: '', memLim: '', memUsed: '' }],
    ['homeFolderUsage', { diskUsed: '', disk: '' }],
    ['storageType', { diskType: '' }],
    ['systemFiles', { system: '' }],
    ['capabilities', { capabilityProfile: '' }],
  ])('reports %s as unreported when acloud gave no value', (field, missing) => {
    expect(unreportedDetailFields({ ...reportedRoom, ...missing })).toEqual([field]);
  });

  it('folds storage type when the listing does not report it', () => {
    const room = listingToRoom({ Name: 'demo' }, 'ph');
    expect(unreportedDetailFields(room)).toContain('storageType');
  });

  it('folds Age together with Created, because Age is derived from it', () => {
    expect(unreportedDetailFields({ ...reportedRoom, createdAt: null })).toEqual([
      'created',
      'age',
    ]);
  });

  it('keeps stopped tiles for their reported reservations and home folder size', () => {
    expect(unreportedDetailFields({ ...reportedRoom, status: 'stopped' })).toEqual([]);
  });

  it('keeps the home folder tile for a size without usage', () => {
    expect(unreportedDetailFields({ ...reportedRoom, diskUsed: '' })).toEqual([]);
  });
});

describe('describeResourceReservations', () => {
  it.each([
    ['250m', '4', { reserved: '0.25 cores', limit: '4 cores' }],
    ['none', 'none', { reserved: 'none', limit: 'none' }],
    ['', '', { reserved: null, limit: null }],
    ['broken', 'unknown', { reserved: null, limit: null }],
    ['0', '0', { reserved: '0 cores', limit: '0 cores' }],
  ])('describes reserved %s and limit %s without guessing', (reserved, limit, expected) => {
    const room = listingToRoom(
      {
        Name: 'demo',
        Status: 'Stopped',
        CPURequest: reserved,
        CPULimit: limit,
        MemRequest: reserved,
        MemLimit: limit,
      },
      'ph',
    );
    expect(describeResourceReservations(room).cpu).toEqual(expected);
  });

  it('writes memory in GiB, like the usage meter', () => {
    const room = listingToRoom({ Name: 'demo', MemRequest: '2Gi', MemLimit: '512Mi' }, 'ph');
    expect(describeResourceReservations(room).memory).toEqual({
      reserved: '2 GiB',
      limit: '0.5 GiB',
    });
  });
});

describe('describeHomeFolderSize', () => {
  it.each([
    ['20Gi', '20 GiB'],
    ['500Mi', '0.49 GiB'],
    ['', null],
    ['broken', null],
  ])('describes %s as %s', (disk, expected) => {
    expect(describeHomeFolderSize(listingToRoom({ Name: 'demo', DiskSize: disk }, 'ph'))).toBe(
      expected,
    );
  });
});
