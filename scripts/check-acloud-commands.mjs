// Checks that every `acloud ...` command the screens show to the user exists in
// the installed acloud. Local only: CI has no acloud.
//
//   node scripts/check-acloud-commands.mjs               check against `acloud` on PATH
//   ACLOUD=/path/to/acloud node scripts/check-acloud-commands.mjs
//   node scripts/check-acloud-commands.mjs --list        print what is found, run nothing
//   node scripts/check-acloud-commands.mjs --self-test   test this script, needs no acloud
import { readdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const frontendSourceFolder = fileURLToPath(new URL('../frontend/src/', import.meta.url));
const acloudBinary = process.env.ACLOUD || 'acloud';
const helpTimeoutMilliseconds = 10_000;

// Texts that look like a command here but are not one. Add the exact text
// (without the leading "acloud ") and say why. Empty: nothing needs it today.
const textsThatAreNotCommands = new Set([]);

// Comments are blanked, not removed, so the line numbers stay right.
function blankComments(source) {
  return source.replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\/|(^|[ \t])\/\/.*$/gm, (comment) =>
    comment.replace(/[^\n]/g, ' '),
  );
}

// What follows "acloud " in the four places a command is written for a reader.
// Prose such as "acloud skips SSH remotes" is not matched.
function commandTextsInLine(line, isTypeScript = true) {
  const texts = [];
  for (const match of line.matchAll(/<code>acloud ([^<]*)<\/code>/g)) texts.push(match[1]);
  for (const match of line.matchAll(/`acloud ([^`]*)`/g)) texts.push(match[1]);
  for (const match of line.matchAll(/\bruns? acloud ([^.'"`<]*)/gi)) texts.push(match[1]);
  // A whole string that is only a command. A sentence has punctuation in it.
  // Not in HTML: an attribute such as aria-label="acloud ..." is a label.
  for (const match of isTypeScript ? line.matchAll(/(['"])acloud ([^'"]*)\1/g) : []) {
    const sentence = /[.,;:!?](\s|$)/.test(match[2]);
    if (!sentence && /^[a-z]/.test(match[2])) texts.push(match[2]);
  }
  return texts;
}

function userFacingSourceFiles() {
  return readdirSync(frontendSourceFolder, { recursive: true })
    .filter((name) => /\.(ts|html)$/.test(name) && !name.endsWith('.spec.ts'))
    .map((name) => fileURLToPath(new URL(name, `file://${frontendSourceFolder}`)))
    .sort();
}

function collectCommandTexts() {
  const found = [];
  for (const file of userFacingSourceFiles()) {
    const lines = blankComments(readFileSync(file, 'utf8')).split('\n');
    lines.forEach((line, index) => {
      for (const text of commandTextsInLine(line, file.endsWith('.ts'))) {
        if (textsThatAreNotCommands.has(text) || leadingWords(`acloud ${text}`).length === 0)
          continue;
        const location = `${file.slice(frontendSourceFolder.length)}:${index + 1}`;
        found.push({ location, text: `acloud ${text.trim()}` });
      }
    });
  }
  return found;
}

// The words before the first flag, placeholder or other argument. Words of a
// sentence that follows the command come along; resolving drops them.
function leadingWords(text) {
  const words = [];
  for (const word of text.split(/\s+/).slice(1)) {
    if (!/^[a-z][a-z0-9-]*$/.test(word)) break;
    words.push(word);
  }
  return words;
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
    if (!/^[a-z][a-z0-9-]*$/.test(word)) break;
    words.push(word);
  }
  return words;
}

const hasSubcommands = (helpText) => /^(Available|Additional) Commands:/m.test(helpText);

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

function listFound(texts) {
  for (const { location, text } of texts) {
    console.log(`${location}  ${text}  ->  words: ${leadingWords(text).join(' ')}`);
  }
}

function check(texts) {
  const runHelp = helpRunner();
  stopWhenAcloudCannotRun(runHelp);
  const unknown = [];
  const paths = new Set();
  for (const { location, text } of texts) {
    const result = resolveCommandPath(leadingWords(text), runHelp);
    if (result.unknown) unknown.push({ location, text, command: result.unknown });
    else if (result.path) paths.add(result.path);
  }
  console.log(`acloud commands shown in the UI (${paths.size}):`);
  for (const path of [...paths].sort()) console.log(`  acloud ${path}`);
  if (unknown.length > 0) {
    console.error(`\nNot known to ${acloudBinary} (${unknown.length}):`);
    for (const { location, text, command } of unknown) {
      console.error(`  ${location}  ${text}   ("acloud ${command}" does not exist)`);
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
  assert.deepEqual(commandTextsInLine('aria-label="acloud compatibility warning"', false), []);
  assert.deepEqual(found('<p>Your acloud config keeps credentials.</p>'), []);
  assert.equal(blankComments('a // acloud x\nb').split('\n').length, 2);
  assert.equal(blankComments('/** `acloud x` */ y').includes('acloud'), false);
  assert.deepEqual(leadingWords('acloud playroom hold NAME --for 2h'), ['playroom', 'hold']);
  assert.deepEqual(leadingWords('acloud shell <cluster>'), ['shell']);

  // A tiny acloud: help text for the groups and leaves below, cobra-style.
  const tree = { playroom: ['list', 'hold'], config: ['view'], shell: null };
  const leafUsage = (path, extra = '') => `Usage:\n  acloud ${path} ${extra}[flags]\n`;
  const runHelp = (words) => {
    const [group, sub, ...rest] = words;
    if (words.length === 0)
      return { status: 0, stdout: 'Usage:\n  acloud [command]\n\nAvailable Commands:\n' };
    if (!(group in tree)) return { status: 1, stdout: '' };
    const subs = tree[group];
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
  console.log('check-acloud-commands self-test passed');
}

const mode = process.argv[2];
if (mode === '--self-test') {
  selfTest();
} else if (mode !== undefined && mode !== '--list') {
  console.error('Usage: check-acloud-commands.mjs [--list | --self-test]');
  process.exit(2);
} else {
  const texts = collectCommandTexts();
  if (texts.length === 0) {
    console.error('Found no acloud commands in frontend/src. The extraction is broken.');
    process.exit(1);
  }
  if (mode === '--list') listFound(texts);
  else check(texts);
}
