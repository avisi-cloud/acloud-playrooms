// Checks that every `acloud ...` command the app shows to the user, or runs
// through its backend, exists in the installed acloud, flags included. Local
// only: CI has no acloud.
//
//   node scripts/check-acloud-commands.mjs               check against `acloud` on PATH
//   ACLOUD=/path/to/acloud node scripts/check-acloud-commands.mjs
//   node scripts/check-acloud-commands.mjs --list        print what is found, run nothing
//   node scripts/check-acloud-commands.mjs --self-test   test this script, needs no acloud
//
// It only ever runs `acloud [command ...] --help`: that changes nothing and
// needs no sign-in.
import { readdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const repositoryRoot = fileURLToPath(new URL('../', import.meta.url));
const acloudBinary = process.env.ACLOUD || 'acloud';
const helpTimeoutMilliseconds = 10_000;

// Where commands are written for the user (frontend) or built to be run (backend).
const sourceFolders = [
  { folder: 'frontend/src/', extensions: /\.(ts|html)$/, language: 'frontend' },
  { folder: 'backend/', extensions: /\.go$/, language: 'go' },
];

// Texts that look like a command here but are not one. `text` is what follows
// "acloud " exactly as written; `reason` says why it is fine.
const textsThatAreNotCommands = [
  {
    text: 'with no command',
    reason: 'backend/cli/guard.go: an error about running acloud without any arguments',
  },
];

// Comments are blanked, not removed, so the line numbers stay right.
function blankComments(source) {
  return source.replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\/|(^|[ \t])\/\/.*$/gm, (comment) =>
    comment.replace(/[^\n]/g, ' '),
  );
}

// What follows "acloud " where a command is written for a reader. Prose such
// as "acloud skips SSH remotes" is not matched.
//   html:     <code>acloud ...</code>, `acloud ...`, "runs acloud ..."
//   frontend: also a string that is only a command: 'acloud auth login'
//   go:       also the Command field of a health check: Command: "acloud auth login"
function commandTextsInLine(line, language = 'frontend') {
  const texts = [];
  for (const match of line.matchAll(/<code>acloud ([^<]*)<\/code>/g)) texts.push(match[1]);
  for (const match of line.matchAll(/`acloud ([^`]*)`/g)) texts.push(match[1]);
  for (const match of line.matchAll(/\bruns? acloud ([^.'"`<]*)/gi)) texts.push(match[1]);
  // A whole string that is only a command. A sentence has punctuation in it.
  // Not in HTML: an attribute such as aria-label="acloud ..." is a label. In Go
  // only where a field holds a command: "acloud did not report X" is an error.
  const wholeStringsAllowed =
    language === 'frontend' ? true : language === 'go' && /\bCommand\s*(:|=)/.test(line);
  for (const match of wholeStringsAllowed ? line.matchAll(/(['"])acloud ([^'"]*)\1/g) : []) {
    const sentence = /[.,;:!?](\s|$)/.test(match[2]);
    if (!sentence && /^[a-z]/.test(match[2])) texts.push(match[2]);
  }
  return texts;
}

const isCommandWord = (word) => /^[a-z][a-z0-9-]*$/.test(word);

// The words before the first flag, placeholder or other argument. Words of a
// sentence that follows the command come along; resolving drops them.
function leadingWords(text) {
  const words = [];
  for (const word of text.split(/\s+/).slice(1)) {
    if (!isCommandWord(word)) break;
    words.push(word);
  }
  return words;
}

// "--playhouse demo", "[--for 2h]" and "--for=2h" name the flags --playhouse and --for.
function flagsInText(text) {
  const flags = [];
  for (const word of text.split(/\s+/)) {
    const match = word.match(/^\[?(--?[a-zA-Z][a-zA-Z0-9-]*)(?:=.*)?\]?$/);
    if (match) flags.push(match[1]);
  }
  return flags;
}

function commandTextsIn(file, source, language) {
  const items = [];
  blankComments(source)
    .split('\n')
    .forEach((line, index) => {
      for (const text of commandTextsInLine(line, language === 'go' ? 'go' : fileLanguage(file))) {
        if (textsThatAreNotCommands.some((exception) => exception.text === text.trim())) continue;
        const words = leadingWords(`acloud ${text}`);
        if (words.length === 0) continue;
        items.push({
          location: `${file}:${index + 1}`,
          kind: 'text',
          shown: `acloud ${text.trim()}`,
          words,
          flags: flagsInText(`acloud ${text}`),
        });
      }
    });
  return items;
}

const fileLanguage = (file) => (file.endsWith('.html') ? 'html' : 'frontend');

// The command paths the Go argument builders run: NewCommandArguments("playroom",
// "connect") and cli.Run(ctx, []string{"auth", "logout"}, ...). The flags are the
// "--flag" strings from the builder's line to the next builder or the end of the
// function: Str("--playhouse", ...), Flag("--force", ...), Add("-o", "json").
function commandBuildersIn(file, source) {
  const lines = blankComments(source).split('\n');
  const builders = [];
  lines.forEach((line, index) => {
    const literals =
      line.match(/NewCommandArguments\(((?:\s*"[^"]*"\s*,?)+)\)/)?.[1] ??
      line.match(/\bcli\.Run\([^,]+,\s*\[\]string\{([^}]*)\}/)?.[1];
    if (literals === undefined) return;
    const words = [];
    for (const literal of literals.matchAll(/"([^"]*)"/g)) {
      if (!isCommandWord(literal[1])) break;
      words.push(literal[1]);
    }
    if (words.length > 0) builders.push({ line: index, words });
  });
  return builders.map((builder, position) => {
    const nextBuilder = builders[position + 1]?.line ?? Infinity;
    let end = builder.line;
    while (end + 1 < lines.length && end + 1 < nextBuilder && !/^}/.test(lines[end])) end++;
    const flags = new Set();
    for (const line of lines.slice(builder.line, end + 1)) {
      for (const match of line.matchAll(/"(--?[a-zA-Z][a-zA-Z0-9-]*)"/g)) flags.add(match[1]);
    }
    return {
      location: `${file}:${builder.line + 1}`,
      kind: 'builder',
      shown: `acloud ${builder.words.join(' ')}`,
      words: builder.words,
      flags: [...flags],
    };
  });
}

function sourceFilesIn(folder, extensions) {
  const base = new URL(folder, `file://${repositoryRoot}`);
  return readdirSync(base, { recursive: true })
    .filter((name) => extensions.test(name) && !/(\.spec\.ts|_test\.go)$/.test(name))
    .map((name) => `${folder}${name}`)
    .sort();
}

function collectCommands() {
  const found = [];
  for (const { folder, extensions, language } of sourceFolders) {
    for (const file of sourceFilesIn(folder, extensions)) {
      const source = readFileSync(`${repositoryRoot}${file}`, 'utf8');
      found.push(...commandTextsIn(file, source, language));
      if (language === 'go') found.push(...commandBuildersIn(file, source));
    }
  }
  return found;
}

// "acloud playroom list [flags]" -> ["playroom", "list"]: acloud prints the
// canonical command path, so an alias such as `ls` resolves to `list`.
function pathInUsage(helpText) {
  const usageLine =
    helpText
      .split(/^Usage:\s*$/m)[1]
      ?.trim()
      .split('\n')[0] ?? '';
  const words = [];
  for (const word of usageLine.split(/\s+/).slice(1)) {
    if (!isCommandWord(word)) break;
    words.push(word);
  }
  return words;
}

const hasSubcommands = (helpText) => /^(Available|Additional) Commands:/m.test(helpText);

// Every flag of a command: its own "Flags:" and the inherited "Global Flags:".
// Cobra prints "  -p, --playhouse string   text"; both spellings count.
function flagsInHelp(helpText) {
  const flags = new Set();
  let inFlags = false;
  for (const line of helpText.split('\n')) {
    if (/^(Global )?Flags:\s*$/.test(line)) inFlags = true;
    else if (/^\S/.test(line) || line.trim() === '') inFlags = false;
    else if (inFlags) {
      const match = line.match(/^\s+(?:(-[a-zA-Z]),\s+)?(--[a-zA-Z0-9-]+)/);
      if (match) for (const flag of [match[1], match[2]]) if (flag) flags.add(flag);
    }
  }
  return flags;
}

// Walks the words one command at a time. `acloud <group> <unknown> --help`
// still exits 0 and prints the group's help, so exit codes alone would pass a
// wrong subcommand; the group's own list of commands decides.
function resolveCommandPath(words, runHelp) {
  const path = [];
  for (const word of words) {
    if (path.length > 0 && !hasSubcommands(runHelp(path).stdout)) break; // the rest are arguments
    const attempt = runHelp([...path, word]);
    const resolved = attempt.status === 0 ? pathInUsage(attempt.stdout) : [];
    if (resolved.length <= path.length) return { unknown: [...path, word].join(' ') };
    path.push(resolved[path.length]);
  }
  return { path: path.join(' ') };
}

// What is wrong with each command, and which flags were checked per command.
function checkCommands(commands, runHelp) {
  const problems = [];
  const flagsPerCommand = new Map();
  for (const command of commands) {
    const result = resolveCommandPath(command.words, runHelp);
    if (result.unknown) {
      problems.push({ ...command, message: `"acloud ${result.unknown}" does not exist` });
      continue;
    }
    const known = flagsInHelp(runHelp(result.path.split(' ')).stdout);
    if (!flagsPerCommand.has(result.path)) flagsPerCommand.set(result.path, new Set());
    for (const flag of command.flags) {
      flagsPerCommand.get(result.path).add(flag);
      if (!known.has(flag)) {
        problems.push({
          ...command,
          message: `"acloud ${result.path}" has no flag ${flag} (see "acloud ${result.path} --help")`,
        });
      }
    }
  }
  return { problems, flagsPerCommand };
}

function helpRunner() {
  const cache = new Map();
  return (words) => {
    const key = words.join(' ');
    if (!cache.has(key)) {
      const run = spawnSync(acloudBinary, [...words, '--help'], {
        encoding: 'utf8',
        timeout: helpTimeoutMilliseconds,
      });
      cache.set(key, { status: run.status, stdout: run.stdout ?? '', error: run.error });
    }
    return cache.get(key);
  };
}

function stopWhenAcloudCannotRun(runHelp) {
  const root = runHelp([]);
  if (root.error?.code === 'ENOENT') {
    console.error(
      `acloud was not found (looked for "${acloudBinary}"). Install it, or set ACLOUD=/path/to/acloud.`,
    );
    process.exit(2);
  }
  if (root.status !== 0) {
    console.error(`"${acloudBinary} --help" did not work. Set ACLOUD to a working acloud.`);
    process.exit(2);
  }
}

function listFound(commands) {
  for (const { location, kind, shown, words, flags } of commands) {
    console.log(
      `${location}  [${kind}]  ${shown}  ->  ${words.join(' ')}  flags: ${flags.join(' ')}`,
    );
  }
}

function check(commands) {
  const runHelp = helpRunner();
  stopWhenAcloudCannotRun(runHelp);
  const { problems, flagsPerCommand } = checkCommands(commands, runHelp);
  const flagCount = [...flagsPerCommand.values()].reduce((sum, flags) => sum + flags.size, 0);
  console.log(
    `acloud commands the app shows or runs (${flagsPerCommand.size} commands, ${flagCount} flags):`,
  );
  for (const [path, flags] of [...flagsPerCommand].sort(([a], [b]) => a.localeCompare(b))) {
    console.log(`  acloud ${path}  ${[...flags].sort().join(' ')}`.trimEnd());
  }
  if (problems.length > 0) {
    console.error(`\nNot known to ${acloudBinary} (${problems.length}):`);
    for (const { location, shown, message } of problems) {
      console.error(`  ${location}  ${shown}   (${message})`);
    }
    process.exit(1);
  }
}

function selfTest() {
  const found = (line) => commandTextsInLine(line);
  assert.deepEqual(found('<code>acloud cluster upgrade</code> or'), ['cluster upgrade']);
  assert.deepEqual(found('use `acloud playroom hold NAME --for 2h` now'), [
    'playroom hold NAME --for 2h',
  ]);
  assert.deepEqual(found("Resume runs acloud playhouse update to finish it.'"), [
    'playhouse update to finish it',
  ]);
  assert.deepEqual(found("Command: 'acloud auth login',"), ['auth login']);
  assert.deepEqual(found("hint: 'acloud skips SSH remotes. Use HTTPS.'"), []);
  assert.deepEqual(found("'acloud could not read which layout this playhouse is on.'"), []);
  assert.deepEqual(commandTextsInLine('aria-label="acloud compatibility warning"', 'html'), []);
  assert.deepEqual(found('<p>Your acloud config keeps credentials.</p>'), []);
  assert.equal(blankComments('a // acloud x\nb').split('\n').length, 2);
  assert.equal(blankComments('/** `acloud x` */ y').includes('acloud'), false);
  assert.deepEqual(leadingWords('acloud playroom hold NAME --for 2h'), ['playroom', 'hold']);
  assert.deepEqual(leadingWords('acloud shell <cluster>'), ['shell']);
  assert.deepEqual(flagsInText('acloud playroom hold NAME --for=2h [--force] -o json - x'), [
    '--for',
    '--force',
    '-o',
  ]);

  // Go: the Command field of a health check is shown, an error is not.
  const goText = (line) => commandTextsInLine(line, 'go');
  assert.deepEqual(goText('\t\tcheck.Command = "acloud auth login"'), ['auth login']);
  assert.deepEqual(goText('\t\treturn errors.New("acloud did not report node pools")'), []);
  assert.deepEqual(goText('\t"Run `acloud auth login --force` first."'), ['auth login --force']);

  // Go: the argument builders. Comments and other string slices are ignored.
  const goSource = [
    'func buildConnectArguments(input ConnectInput) []string {',
    '\t// acloud playroom nonsense',
    '\treturn cli.NewCommandArguments("playroom", "connect").Positional(input.Name).',
    '\t\tStr("--playhouse", input.Playhouse).',
    '\t\tFlag("--force-install", input.ForceInstall).Build()',
    '}',
    '',
    'func Logout(ctx context.Context) error {',
    '\t_, err := cli.Run(ctx, []string{"auth", "logout", "-o", "json"}, cli.Options{})',
    '\treturn err',
    '}',
    '',
    'func ghToken() []string { return []string{"auth", "token", "--hostname", host} }',
  ].join('\n');
  assert.deepEqual(
    commandBuildersIn('backend/x.go', goSource).map(({ location, words, flags }) => ({
      location,
      words,
      flags,
    })),
    [
      {
        location: 'backend/x.go:3',
        words: ['playroom', 'connect'],
        flags: ['--playhouse', '--force-install'],
      },
      { location: 'backend/x.go:9', words: ['auth', 'logout'], flags: ['-o'] },
    ],
  );
  const twoInOneFunction = [
    'func two() {',
    '\ta := cli.NewCommandArguments("config", "view").Build()',
    '\tb := cli.NewCommandArguments("config", "set-credential-store").Add("--force").Build()',
    '}',
  ].join('\n');
  assert.deepEqual(
    commandBuildersIn('backend/y.go', twoInOneFunction).map(({ words, flags }) => ({
      words,
      flags,
    })),
    [
      { words: ['config', 'view'], flags: [] },
      { words: ['config', 'set-credential-store'], flags: ['--force'] },
    ],
  );

  // Cobra help: flags with and without a short form, own and global.
  const leafHelp = [
    'Usage:',
    '  acloud playroom hold NAME | - --for DURATION [flags]',
    '',
    'Flags:',
    '      --for string   how long',
    '  -h, --help         help for hold',
    '',
    'Global Flags:',
    '  -p, --playhouse string   the playhouse',
    '',
  ].join('\n');
  assert.deepEqual(
    [...flagsInHelp(leafHelp)].sort(),
    ['--for', '--help', '--playhouse', '-h', '-p'].sort(),
  );
  assert.deepEqual([...flagsInHelp('Usage:\n  acloud shell [flags]\n')], []);

  // A tiny acloud: help text for the groups and leaves below, cobra-style.
  const tree = {
    playroom: { subs: ['list', 'hold'], flags: ['  -p, --playhouse string'] },
    config: { subs: ['view'], flags: [] },
    shell: null,
  };
  const leafFlags = { 'playroom hold': ['      --for string'], 'config view': [], shell: [] };
  const flagsSection = (path, own) => {
    const group = tree[path.split(' ')[0]];
    const inherited = group?.flags ?? [];
    return (
      `\nFlags:\n  -h, --help   help\n${own.join('\n')}\n` +
      (inherited.length ? `\nGlobal Flags:\n${inherited.join('\n')}\n` : '')
    );
  };
  const leafUsage = (path, extra = '') =>
    `Usage:\n  acloud ${path} ${extra}[flags]\n${flagsSection(path, leafFlags[path] ?? [])}`;
  const runHelp = (words) => {
    const [group, sub, ...rest] = words;
    if (words.length === 0)
      return { status: 0, stdout: 'Usage:\n  acloud [command]\n\nAvailable Commands:\n' };
    if (!(group in tree)) return { status: 1, stdout: '' };
    const subs = tree[group]?.subs ?? null;
    if (subs === null) return { status: 0, stdout: leafUsage(group) };
    const groupHelp = `Usage:\n  acloud ${group} [command]\n\nAvailable Commands:\n  ${subs.join('\n  ')}\n`;
    if (!sub || !subs.includes(sub)) return { status: 0, stdout: groupHelp }; // cobra prints the group help
    return { status: 0, stdout: leafUsage(`${group} ${sub}`, rest.length ? '' : 'NAME ') };
  };
  assert.deepEqual(resolveCommandPath(['playroom', 'hold'], runHelp), { path: 'playroom hold' });
  assert.deepEqual(resolveCommandPath(['playroom', 'hold', 'demo'], runHelp), {
    path: 'playroom hold',
  });
  assert.deepEqual(resolveCommandPath(['shell', 'keeps'], runHelp), { path: 'shell' });
  assert.deepEqual(resolveCommandPath(['context', 'list'], runHelp), { unknown: 'context' });
  assert.deepEqual(resolveCommandPath(['playroom', 'recreate'], runHelp), {
    unknown: 'playroom recreate',
  });

  const command = (shown, words, flags = []) => ({ location: 'x:1', shown, words, flags });
  const good = checkCommands(
    [
      command(
        'acloud playroom hold',
        ['playroom', 'hold'],
        ['--for', '--playhouse', '-p', '--help'],
      ),
      command('acloud shell', ['shell']),
    ],
    runHelp,
  );
  assert.deepEqual(good.problems, []);
  assert.deepEqual([...good.flagsPerCommand.get('playroom hold')].sort(), [
    '--for',
    '--help',
    '--playhouse',
    '-p',
  ]);
  // The reason this script exists: a command that is not there.
  const bad = checkCommands(
    [
      command('acloud context list', ['context', 'list']),
      command('acloud playroom hold --until 5pm', ['playroom', 'hold'], ['--until']),
      command('acloud shell --playhouse demo', ['shell'], ['--playhouse']),
    ],
    runHelp,
  );
  assert.deepEqual(
    bad.problems.map(({ message }) => message),
    [
      '"acloud context" does not exist',
      '"acloud playroom hold" has no flag --until (see "acloud playroom hold --help")',
      '"acloud shell" has no flag --playhouse (see "acloud shell --help")',
    ],
  );
  console.log('check-acloud-commands self-test passed');
}

const mode = process.argv[2];
if (mode === '--self-test') {
  selfTest();
} else if (mode !== undefined && mode !== '--list') {
  console.error('Usage: check-acloud-commands.mjs [--list | --self-test]');
  process.exit(2);
} else {
  const commands = collectCommands();
  if (commands.length === 0) {
    console.error('Found no acloud commands in frontend/src or backend. The extraction is broken.');
    process.exit(1);
  }
  if (mode === '--list') listFound(commands);
  else check(commands);
}
