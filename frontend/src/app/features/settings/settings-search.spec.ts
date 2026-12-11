import { searchSettings, SETTINGS_SEARCH_ENTRIES } from './settings-search';

describe('Settings search', () => {
  it('finds matching labels in multiple categories and ranks contiguous matches first', () => {
    const results = searchSettings('  STORAGE  ');
    expect(results.slice(0, 2).map(({ label, path }) => [label, path])).toEqual([
      ['Storage', 'playrooms'],
      ['Credential storage', 'acloud'],
    ]);
  });

  it('finds partial labels with missing letters', () => {
    expect(searchSettings('bggrn')[0].label).toBe('Background grain');
  });

  it('returns no results for blank or unmatched queries', () => {
    expect(searchSettings('   ')).toEqual([]);
    expect(searchSettings('zzzzzz')).toEqual([]);
  });

  it('finds the installed versions in About', () => {
    expect(searchSettings('acloud version')[0]).toMatchObject({
      path: 'about',
      id: 'versions-title',
    });
  });

  it('keeps labels unique because results are tracked by label', () => {
    const labels = SETTINGS_SEARCH_ENTRIES.map(({ label }) => label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('finds every entry by its visible label', () => {
    for (const entry of SETTINGS_SEARCH_ENTRIES) {
      expect(searchSettings(entry.label)).toContain(entry);
    }
  });
});
