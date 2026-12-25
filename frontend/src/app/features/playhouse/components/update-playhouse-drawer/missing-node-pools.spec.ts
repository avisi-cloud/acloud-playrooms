import type { NodePoolDetails } from '../../../../core/services/wails-api';
import { missingNodePools } from './missing-node-pools';

function pool(name: string, labels: Record<string, string>): NodePoolDetails {
  return { name, labels } as unknown as NodePoolDetails;
}

const system = pool('system', {});
const playrooms = pool('playrooms', { playroom: 'true' });
const privileged = pool('playrooms-privileged', { 'playroom-privileged': 'true' });

describe('missingNodePools', () => {
  it('finds nothing missing when all three pools are there', () => {
    expect(missingNodePools([system, playrooms, privileged])).toEqual([]);
  });

  it('names the privileged pool of a playhouse from before it existed', () => {
    expect(missingNodePools([system, playrooms])).toEqual(['privileged']);
  });

  it('names every pool of a playhouse that has none', () => {
    expect(missingNodePools([])).toEqual(['system', 'playrooms', 'privileged']);
  });

  it('finds a playroom pool by its label, whatever it is called', () => {
    expect(
      missingNodePools([
        system,
        pool('renamed', { playroom: 'true' }),
        pool('renamed-privileged', { 'playroom-privileged': 'true' }),
      ]),
    ).toEqual([]);
  });

  it('does not take a label that is not true, or a missing label map, for a pool', () => {
    expect(
      missingNodePools([
        system,
        pool('playrooms', { playroom: 'false' }),
        { name: 'other', labels: null } as unknown as NodePoolDetails,
      ]),
    ).toEqual(['playrooms', 'privileged']);
  });
});
