import { portFixOf, portProblemOf } from './port-forward';

describe('portProblemOf', () => {
  it('accepts a port and a host:container pair', () => {
    expect(portProblemOf('3000')).toBeUndefined();
    expect(portProblemOf('8080:80')).toBeUndefined();
    expect(portProblemOf('65535')).toBeUndefined();
  });

  it('names a number above the highest port', () => {
    expect(portProblemOf('80800')).toBe("80800 isn't a port. Ports go from 1 to 65535.");
    expect(portProblemOf('0')).toBe("0 isn't a port. Ports go from 1 to 65535.");
  });

  it('refuses text and extra colons', () => {
    expect(portProblemOf('web')).toBe("web isn't a port. Write 3000 or 8080:3000.");
    expect(portProblemOf('1:2:3')).toContain('too many colons');
  });
});

describe('portFixOf', () => {
  it('offers the colon form for a wrong separator', () => {
    expect(portFixOf('8080-80')).toEqual({ label: 'Use 8080:80', entry: '8080:80' });
  });

  it('offers nothing when the fixed entry would still be wrong', () => {
    expect(portFixOf('80800-80')).toBeUndefined();
    expect(portFixOf('3000')).toBeUndefined();
  });
});
