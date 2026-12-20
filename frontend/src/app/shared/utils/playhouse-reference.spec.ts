import type { PlayhouseEntry } from '../models/playhouse';
import {
  describePlayhouseScope,
  findPlayhouse,
  isChosenPlayhouse,
  playhouseReference,
} from './playhouse-reference';

const entry = (Slug: string, Environment: string) => ({ Slug, Environment });

describe('playhouseReference', () => {
  it('uses the slug when it is unique', () => {
    const listed = [entry('playhouse-a', 'production'), entry('playhouse-b', 'staging')];
    expect(playhouseReference(listed[0], listed)).toBe('playhouse-a');
  });

  it('adds the environment when two playhouses share a slug', () => {
    const listed = [entry('playhouse-demo', 'production'), entry('playhouse-demo', 'staging')];
    expect(playhouseReference(listed[0], listed)).toBe('production/playhouse-demo');
    expect(playhouseReference(listed[1], listed)).toBe('staging/playhouse-demo');
  });

  it('keeps the slug when the environment is not reported', () => {
    const listed = [entry('playhouse-demo', ''), entry('playhouse-demo', '')];
    expect(playhouseReference(listed[0], listed)).toBe('playhouse-demo');
  });
});

describe('isChosenPlayhouse', () => {
  const listed = [entry('playhouse-demo', 'production'), entry('playhouse-demo', 'staging')];

  it('chooses only the playhouse in the chosen environment', () => {
    expect(isChosenPlayhouse(listed[0], 'staging/playhouse-demo', listed)).toBe(false);
    expect(isChosenPlayhouse(listed[1], 'staging/playhouse-demo', listed)).toBe(true);
  });

  it('chooses nothing when nothing is chosen', () => {
    expect(isChosenPlayhouse(entry('', ''), '', [entry('', '')])).toBe(false);
  });
});

describe('describePlayhouseScope', () => {
  const base = { Environment: '', CloudAccount: '' } as PlayhouseEntry;

  it('joins what the list reported', () => {
    expect(
      describePlayhouseScope({
        ...base,
        Environment: 'production',
        CloudAccount: 'Hetzner (hcloud)',
      }),
    ).toBe('production · Hetzner (hcloud)');
  });

  it('shows only what is known', () => {
    expect(describePlayhouseScope({ ...base, Environment: 'staging' })).toBe('staging');
    expect(describePlayhouseScope(base)).toBe('');
  });
});

describe('findPlayhouse', () => {
  const listed = [
    { Slug: 'playhouse-demo', Environment: 'staging' },
    { Slug: 'playhouse-demo', Environment: 'production' },
    { Slug: 'playhouse-solo', Environment: 'staging' },
  ];

  it('finds a same-named playhouse by its environment reference', () => {
    expect(findPlayhouse('production/playhouse-demo', listed)).toBe(listed[1]);
  });

  it('finds a playhouse by its bare slug', () => {
    expect(findPlayhouse('playhouse-solo', listed)).toBe(listed[2]);
    expect(findPlayhouse('playhouse-demo', listed)).toBe(listed[0]);
  });

  it('finds nothing for an unknown reference', () => {
    expect(findPlayhouse('playhouse-gone', listed)).toBeUndefined();
  });
});
