import { forwardsOf, portChoicesFor, rememberForwards, rememberedForwards } from './local-forward';

describe('local forwards', () => {
  const reported = [
    { Port: 3000, TargetPort: 3000 },
    { Port: 8080, TargetPort: 80 },
  ];

  it('lists every reported port, all switched off by default', () => {
    expect(portChoicesFor(reported, [])).toEqual([
      { localPort: 3000, remotePort: 3000, on: false },
      { localPort: 8080, remotePort: 80, on: false },
    ]);
  });

  it('switches on the ports this session forwarded before', () => {
    expect(
      portChoicesFor(reported, [{ LocalPort: 8080, RemotePort: 80 }]).map((c) => c.on),
    ).toEqual([false, true]);
  });

  it('does not match a remembered port that now reaches another target', () => {
    expect(
      portChoicesFor(reported, [{ LocalPort: 8080, RemotePort: 8080 }]).map((c) => c.on),
    ).toEqual([false, false]);
  });

  it('has nothing for a room that reports no ports', () => {
    expect(portChoicesFor(undefined, [])).toEqual([]);
    expect(portChoicesFor([], [])).toEqual([]);
  });

  it('leaves out a reported number that is not a port', () => {
    expect(
      portChoicesFor(
        [
          { Port: 0, TargetPort: 80 },
          { Port: 80, TargetPort: 70000 },
          { Port: 22, TargetPort: 22 },
        ],
        [],
      ),
    ).toEqual([{ localPort: 22, remotePort: 22, on: false }]);
  });

  it('turns only the switched-on ports into forwards', () => {
    expect(
      forwardsOf([
        { localPort: 3000, remotePort: 3000, on: true },
        { localPort: 8080, remotePort: 80, on: false },
      ]),
    ).toEqual([{ LocalPort: 3000, RemotePort: 3000 }]);
    expect(forwardsOf([])).toEqual([]);
  });

  it('remembers forwards per room and playhouse for the session', () => {
    const room = { name: 'remember-me', playhouse: 'ph' };
    expect(rememberedForwards(room)).toEqual([]);
    rememberForwards(room, [{ LocalPort: 8080, RemotePort: 3000 }]);
    expect(rememberedForwards(room)).toEqual([{ LocalPort: 8080, RemotePort: 3000 }]);
    expect(rememberedForwards({ ...room, playhouse: 'other' })).toEqual([]);
    expect(rememberedForwards({ ...room, name: 'other' })).toEqual([]);
    rememberForwards(room, []);
    expect(rememberedForwards(room)).toEqual([]);
  });
});
