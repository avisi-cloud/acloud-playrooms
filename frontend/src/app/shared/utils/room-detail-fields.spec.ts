import { Playroom } from '../models';
import { listingToRoom } from './playroom-mappers';
import {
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
    ['homeFolderUsage', { diskUsed: '' }],
    ['homeFolder', { disk: '' }],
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

  it('keeps stopped CPU and memory tiles for their reported reservations', () => {
    expect(unreportedDetailFields({ ...reportedRoom, status: 'stopped' })).toEqual([
      'homeFolderUsage',
    ]);
  });
});

describe('describeResourceReservations', () => {
  it.each([
    ['250m', '4', { reserved: '250m', limit: '4' }],
    ['none', 'none', { reserved: 'none', limit: 'none' }],
    ['', '', { reserved: null, limit: null }],
    ['broken', 'unknown', { reserved: null, limit: null }],
    ['0', '0', { reserved: '0', limit: '0' }],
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
    expect(describeResourceReservations(room)).toEqual({ cpu: expected, memory: expected });
  });
});
