import { shortImageName } from './image-name';

const hash = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

describe('shortImageName', () => {
  it('keeps an empty image empty so the caller can show Not reported', () => {
    expect(shortImageName('')).toBe('');
  });

  it('keeps a catalog alias', () => {
    expect(shortImageName('opencode')).toBe('opencode');
  });

  it('keeps a name with a tag', () => {
    expect(shortImageName('ubuntu:24.04')).toBe('ubuntu:24.04');
  });

  it('drops the registry path and keeps the tag', () => {
    expect(shortImageName('registry.example.test/playrooms/opencode:latest')).toBe(
      'opencode:latest',
    );
  });

  it('does not take a registry port for a tag', () => {
    expect(shortImageName('registry.example.test:5000/team/app')).toBe('app');
  });

  it('drops the digest when there is a tag', () => {
    expect(shortImageName(`ghcr.io/org/app:1.2@sha256:${hash}`)).toBe('app:1.2');
  });

  it('shortens the digest when there is no tag', () => {
    expect(shortImageName(`ghcr.io/org/app@sha256:${hash}`)).toBe('app@sha256:0123456789ab');
  });
});
