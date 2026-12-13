import { apiKeyOfImage } from './images';

describe('apiKeyOfImage', () => {
  it.each(['claude-code', 'claude-code-rootless', 'claude-code-dind'])(
    'knows the key of the %s alias',
    (alias) => {
      expect(apiKeyOfImage(alias)).toBe('ANTHROPIC_API_KEY');
    },
  );

  it.each([
    'opencode',
    '',
    'Claude-Code',
    ' claude-code',
    'claude-code:latest',
    'registry.example.com/library/playrooms/claude-code:latest',
    'claude-code-other',
    'constructor',
    '__proto__',
    'toString',
  ])('has no key for %j', (image) => {
    expect(apiKeyOfImage(image)).toBeUndefined();
  });
});
