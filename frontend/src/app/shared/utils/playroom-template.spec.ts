import { blankCreateForm } from './forms';
import {
  createFormFromTemplate,
  decodePlayroomTemplates,
  templateFromCreateForm,
} from './playroom-template';

describe('Playroom templates', () => {
  it('keeps only environment keys and excludes identity, SSH keys and acknowledgement', () => {
    const form = {
      ...blankCreateForm('demo-house'),
      name: 'source',
      sshKey: '/private/key',
      env: ['TOKEN=secret', ' TOKEN ', 'EMPTY=', ''],
      acknowledgePrivileged: true,
    };
    const template = templateFromCreateForm(' Web ', form);
    expect(template.name).toBe('Web');
    expect(template.options.env).toEqual(['TOKEN', 'EMPTY']);
    const json = JSON.stringify(template);
    for (const value of ['secret', '/private/key', 'source', 'demo-house', 'acknowledgePrivileged'])
      expect(json).not.toContain(value);
    expect(form.env[0]).toBe('TOKEN=secret');
  });

  it('round trips all options and applies without carrying identity or acknowledging privileged mode', () => {
    const source = {
      ...blankCreateForm('old'),
      image: 'base',
      storage: '40Gi',
      idleTimeout: '90m',
      cpuReq: '2',
      cpuLim: '4',
      memReq: '4Gi',
      memLim: '8Gi',
      env: ['TOKEN'],
      git: ['https://github.com/example/web.git'],
      copy: ['/tmp/demo'],
      ports: ['8080:80'],
      privileged: true,
      acknowledgePrivileged: true,
    };
    const template = templateFromCreateForm('Web', source);
    const parsed = decodePlayroomTemplates(JSON.stringify({ version: 1, templates: [template] }));
    expect(parsed).toEqual([template]);
    const target = { ...blankCreateForm('current'), name: 'new-room', sshKey: '/current/key' };
    const applied = createFormFromTemplate(parsed[0], target);
    expect(applied).toEqual({
      ...target,
      ...template.options,
      capAdd: [''],
      httpProxyEnv: [''],
      httpProxyFiles: [''],
      acknowledgePrivileged: false,
    });
    applied.env.push('OTHER');
    expect(template.options.env).toEqual(['TOKEN']);
  });

  it('refuses unknown fields, versions, values, duplicate names and incomplete options', () => {
    const template = templateFromCreateForm('Web', blankCreateForm(''));
    const file = { version: 1, templates: [template] };
    for (const invalid of [
      { ...file, version: 2 },
      { ...file, unknown: true },
      { ...file, templates: [{ ...template, unknown: true }] },
      { ...file, templates: [{ ...template, constructor: 'unknown' }] },
      {
        ...file,
        templates: [{ ...template, options: { ...template.options, env: ['TOKEN=secret'] } }],
      },
      {
        ...file,
        templates: [{ ...template, options: { ...template.options, exposure: 'public' } }],
      },
      {
        ...file,
        templates: [{ ...template, options: { ...template.options, privileged: 'yes' } }],
      },
      { ...file, templates: [template, template] },
      { ...file, templates: [{ name: 'Web', options: {} }] },
    ])
      expect(() => decodePlayroomTemplates(JSON.stringify(invalid))).toThrow();
  });

  it('keeps only the keys of the HTTP proxy variables and the rest of its options', () => {
    const form = {
      ...blankCreateForm('demo-house'),
      httpProxyImage: 'registry.example.com/proxy:1',
      httpProxyEnv: ['PROXY_TOKEN=secret', 'UPSTREAM', ''],
      httpProxyFiles: ['./proxy.yaml:/etc/proxy/proxy.yaml', ' '],
      httpProxyGenerateCADir: '/etc/proxy/ca',
    };
    const template = templateFromCreateForm('Proxied', form);
    expect(template.options).toMatchObject({
      httpProxyImage: 'registry.example.com/proxy:1',
      httpProxyEnv: ['PROXY_TOKEN', 'UPSTREAM'],
      httpProxyFiles: ['./proxy.yaml:/etc/proxy/proxy.yaml'],
      httpProxyCAFile: '',
      httpProxyGenerateCADir: '/etc/proxy/ca',
    });
    expect(JSON.stringify(template)).not.toContain('secret');
    expect(decodePlayroomTemplates(JSON.stringify({ version: 1, templates: [template] }))).toEqual([
      template,
    ]);
    const applied = createFormFromTemplate(template, blankCreateForm('current'));
    expect(applied.httpProxyEnv).toEqual(['PROXY_TOKEN', 'UPSTREAM']);
  });

  it('still imports a template file from before the HTTP proxy options', () => {
    const template = templateFromCreateForm('Old', blankCreateForm(''));
    const older: Record<string, unknown> = { ...template.options };
    for (const key of [
      'httpProxyImage',
      'httpProxyEnv',
      'httpProxyFiles',
      'httpProxyCAFile',
      'httpProxyGenerateCADir',
    ])
      delete older[key];
    const [imported] = decodePlayroomTemplates(
      JSON.stringify({ version: 1, templates: [{ name: 'Old', options: older }] }),
    );
    expect(imported).toEqual(template);
  });

  it('applies the current default when a saved template predates idle stop', () => {
    const template = templateFromCreateForm('Old', blankCreateForm(''));
    delete template.options.idleTimeout;
    const [imported] = decodePlayroomTemplates(
      JSON.stringify({ version: 1, templates: [template] }),
    );
    const applied = createFormFromTemplate(imported, {
      ...blankCreateForm(''),
      idleTimeout: 'off',
    });
    expect(applied.idleTimeout).toBeUndefined();
  });

  it('rejects invalid idle timeouts and leaves them out of ephemeral templates', () => {
    const form = { ...blankCreateForm(''), idleTimeout: '5m' };
    const template = templateFromCreateForm('Invalid', form);
    const json = JSON.stringify({ version: 1, templates: [template] });
    expect(() => decodePlayroomTemplates(json)).toThrow('at least 15 minutes');
    expect(
      templateFromCreateForm('Disposable', { ...form, ephemeral: true }).options.idleTimeout,
    ).toBe('');
  });

  it('refuses HTTP proxy variables with a value', () => {
    const template = templateFromCreateForm('Web', blankCreateForm(''));
    const invalid = {
      version: 1,
      templates: [{ ...template, options: { ...template.options, httpProxyEnv: ['A=b'] } }],
    };
    expect(() => decodePlayroomTemplates(JSON.stringify(invalid))).toThrow();
  });
});
