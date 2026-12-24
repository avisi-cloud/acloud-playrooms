# The backend

The Go in `backend/`. It turns what a user filled in on a screen into an
`acloud` command line, runs it, and reports what happened.

[`ARCHITECTURE.md`](ARCHITECTURE.md) is the rulebook — what the GUI is and is
not allowed to do, and why. This is the code tour: what lives in each package,
what the important types do, and how to add to it.

## Contents

- [Shape of the package](#shape-of-the-package) — the tree, and the one import rule
- [`cli` — the engine](#cli--the-engine) — arguments, execution, output, errors, redaction
- [Command packages](#command-packages) — `playroom`, `playhouse`, and the file shape
- [`config` — pickers without fzf](#config--pickers-without-fzf)
- [`terminal` and `auth` — the hand-off](#terminal-and-auth--the-hand-off)
- [`local` — the documented exceptions](#local--the-documented-exceptions)
- [Tests](#tests) — what each layer proves
- [Naming](#naming) — the house rule, and how Go differs
- [Adding a command](#adding-a-command) — end to end

## Shape of the package

The Wails side, the `App` type and its methods, the window, menu bar, Dock and
login item, lives in `internal/gui/`; the file names in this guide that are not
under `backend/` are there. The repository root keeps only `embed.go`, because a
Go embed cannot reach above its own folder: it embeds `frontend/dist` and
`build/config.yml` and starts `internal/gui`. Keep new GUI files in
`internal/gui/`, not at the root.

```
backend/
  cli/          runs commands, streams output, cancels; knows no specific command
    clitest/    test support shared by the command packages
  playroom/     one file per command: input struct + argument builder + entry point
  playhouse/    same
  config/       context and organisation switching, ephemeral shell setting
  auth/         acloud auth login (hand-off) and logout
  terminal/     hand-off to the user's terminal for the interactive commands
  tools/        Tailscale discovery, saved path, and child-process PATH
  local/        the documented exceptions: direct reads with no CLI equivalent
```

Two import rules hold the whole thing together:

**`cli` never imports a command package.** It knows how to run a set of
arguments, not what any of them mean. That is what keeps it testable against a
fake binary, and what stops command-specific behaviour leaking into the runner.

**`backend` never imports Wails and never executes the root Cobra tree.**
Backend packages build and test headless. `main/` owns application wiring;
this module has no dependency on the private CLI source. The UI event sink is injected
through `Emitter`, keeping command execution independent of the toolkit.

## `cli` — the engine

### Building arguments

`CommandArguments` (in `arguments.go`) is how every command serializes its input. It exists so
the rule that matters is written once instead of copy-pasted into a dozen
builders: **a flag is forwarded only when the GUI actually set it**, so the
command applies its own default — including anything the user configured with
`playroom config`.

| Method                  | Emits                                  | Use for                                                                                                                                    |
| ----------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `Positional(v)`         | `v`, even when blank                   | required positionals — dropping a blank one shifts every later argument into the wrong slot, so it goes through and the command rejects it |
| `OptionalPositional(v)` | `v` when non-blank                     | positionals with a command-side default                                                                                                    |
| `Str(flag, v)`          | `--flag v` when non-blank              | ordinary string flags                                                                                                                      |
| `Repeat(flag, vs)`      | one `--flag v` per non-blank value     | `--env`, `--git`, `--copy`, `--port`, `--cap-add`, `--allow-ip`, `--remove-ip`                                                             |
| `Int(flag, n)`          | `--flag n` when `n > 0`                | counts; zero means "not set"                                                                                                               |
| `Flag(flag, b)`         | bare `--flag` when true                | presence-only booleans: `--ephemeral`, `--no-wait`, `--force`                                                                              |
| `Explicit(flag, b)`     | `--flag=true` / `--flag=false`, always | booleans whose CLI default is true, or that the command reads through `flag.Changed`                                                       |
| `Add(v...)`             | verbatim                               | escape hatch — `--yes`, `-o json`, everything past `--`                                                                                    |

`Explicit` is the interesting one. Only `--read-only`, `--privileged`,
`--workspace-namespace` and `--forward-agent` use it. All four can be defaulted
to true through `playroom config`, so a bare `--flag` cannot express "the user turned this off" and
omitting it cannot express "the user deliberately left it on". A definite toggle
in the UI has to send a definite value. `playroom update --nodeport-ssh` uses it
too, because `--nodeport-ssh=false` is how the update removes it.

`CommandArguments` is pure serialization — no defaults, no validation, no behaviour. That is
what makes the argument tests straightforward. A fixed set of values, such as
`playroom.Capabilities` and `playroom.Exposure`, is a typed string with a
`Validate()`, and the command's entry point refuses an unknown value before
anything runs.

### Running it

`Runner.Run(ctx, arguments, Options)` executes `acloud <arguments...>` and waits.

The binary is resolved by `binary.go` in the order listed in
[Architecture](ARCHITECTURE.md#running-commands) and cached per Runner until
`forgetResolvedBinary` clears it. `DescribeBinary` reports the outcome for the
settings screen; `SaveConfiguredBinary` checks a candidate with `acloud version`
before storing it, so an unusable path cannot be saved. Tests point the Runner
at a fake program with `WithExecutable`.

```go
type Options struct {
    OperationID string // stream output under this id, and make the run cancellable
    Stdin       string // pre-answer a prompt the command has no --yes for
}

type Result struct {
    Stdout   string
    Stderr   string
    ExitCode int
}
```

**`OperationID` is the switch between the two modes**, and the difference is not
cosmetic:

- **With an id**, each stream is scanned line by line and every line is emitted
  to the UI as it arrives. That is what makes the activity log live rather than
  a post-mortem dump, and it is what `Cancel(opID)` hooks into.
- **Without one**, the streams are copied wholesale. That is the path quick
  reads like `list -o json` take, and copying rather than line-splitting is what
  keeps their output byte-exact for the JSON decoder.

Polled reads pass no id on purpose. A room list refreshing every ten seconds
would bury everything worth reading.

Started events carry `startedAt`; done events carry the same start, `endedAt`,
`durationMilliseconds` and the actual exit code. Times are UTC RFC3339 with
subsecond precision; duration uses Go's monotonic clock. `App.ExportActivityLog`
opens the Wails save dialog and writes the frontend's retained redacted log as
UTF-8 text; it does not fetch or re-run any command.

### Cancellation

`Run` registers its cancel func under the `OperationID` while in flight.
`Cancel(operationID)` looks it up and calls it, reporting whether anything was
running.

Cancelling **interrupts before killing**: `cmd.Cancel` sends `os.Interrupt` and
`cmd.WaitDelay` gives the child five seconds to exit on its own. Playroom
commands clean up on interrupt — removing `known_hosts` entries, scaling node
pools back down — and killing outright would strand that work.

A cancelled command also exits non-zero. `outcomeOf` checks `ctx.Err()` first and
reports the cancellation, because that is the fact the caller acts on: the UI
shows "cancelled", not "failed".

### Output capture

`boundedBuffer` (in `output.go`) is a bounded, never-failing `io.Writer`. Two limits
matter:

- **4 MiB per stream.** It keeps the _head_, so captured JSON stays parseable.
  Writes past the ceiling are dropped rather than erroring — failing a command
  because of our own buffer limit would be worse than losing trailing output.
- **1 MiB per line** for the streaming scanner. bufio's 64 KiB default is too
  small for a one-line JSON listing. If a line exceeds even that, the reader
  keeps draining so the child never blocks writing into a full pipe.

### Errors

A non-zero exit becomes an `*ExitError` carrying the arguments, the exit code
and the CLI's own stderr.

`Error()` returns **everything from cobra's `Error: ` marker onwards**, with the
marker itself removed — the explanation and whatever the command printed after
it, in the order it was written. Failing that marker, the **last three non-blank
lines**, since cobra prints usage and progress first and the failure last. If
there is no usable stderr at all it falls back to `<command> exited with code N`.

Taking the message whole rather than as a blind tail is what lets the frontend
show it as a failure and, underneath, what to do about it: acloud writes most
errors as `<problem>; <remedy>` or as a failure followed by the command that is
safe to re-run, and a tail can start halfway through one of those — leaving a
remedy on screen with nothing explaining what it was for. `explainFailure` in
`frontend/src/app/shared/utils/cli-error.ts` is the other half.

The predecessor discarded all of this and surfaced a bare `exit status 1`.

### Events

```go
type Emitter func(Event)
```

`Event` has three types — `cli:started` (carries the command line), `cli:output`
(carries a stream and a line), `cli:done` (carries the exit code and any error).
The values double as the Wails event names the frontend subscribes to.

The emitter is an injected function, not a Wails call. That is the seam that
keeps this package headless: the runner is testable without a running
application, a CLI-only build never drags the GUI toolkit in, and `events.go`
supplies the real one at startup.

### Redaction

`playhouse create` takes a Tailscale OAuth secret on its command line, and the
GUI shows commands verbatim. Two mechanisms cover the two ways it could leak:

- **`redactArguments`** blanks the value of any flag whose _name_ contains `secret`,
  `token`, `password` or `passwd`. Matching is by substring, so a credential
  flag added to the CLI later is redacted by default instead of leaking until
  someone remembers this file.
- **`RedactText`** blanks any credential appearing verbatim in free text, given
  the arguments it was passed on. This one is needed because a command that
  _rejects_ a credential quotes it back: cobra's own parse failure is
  `invalid argument "…" for "--tailscale-oauth-client-secret" flag`. The secret
  reaches the user through stderr, not through the arguments. Very short values
  are skipped, since blanking a three-character string would corrupt unrelated
  text.

Both apply only to what is displayed — previews, the activity log, error
messages. `Run` always executes the real arguments.

### The guard

`rejectArgumentsTheGUIMustNeverRun` refuses two argument lists: an empty one,
and `playhouse interface` behind any of its aliases (`playhouse`, `playhouses`,
`ph`, `house`). The installed CLI may launch this app for that command, so executing it from
the GUI could open another window.

The aliases are maintained locally to avoid importing private CLI code.
Runner tests exercise the guard; there is no public test against the private
command tree.

### Previews

`Preview(arguments)` prepends `acloud` and redacts; `PreviewString` renders that
as one copy-pasteable line, quoting only arguments that need it. `Quote` is also
what the terminal hand-off uses to build the line it passes to the emulator,
where an unquoted path would be re-split by the shell.

The preview and the executed command come from one value, so they cannot
disagree. See [ARCHITECTURE.md](ARCHITECTURE.md#command-previews) for what
happened when they were two.

### Package-level helpers

`default.go` holds a package-level `Runner` behind `cli.Run`, `cli.Cancel`,
`cli.SetEmitter` and `cli.Executable`. Production uses those; tests construct
their own `Runner` with options.

## Command packages

`playroom` and `playhouse` are the same shape. One file per command, three
parts, no more:

```go
// 1. what the GUI collected
type DeleteInput struct {
    Name         string
    Playhouse    string
    Force        bool
    NoWait       bool
    WaitTimeout  string
    ForceInstall bool
}

// 2. a thin entry point
func Delete(ctx context.Context, operationID string, input DeleteInput) error {
    _, err := cli.Run(ctx, buildDeleteArguments(input), cli.Options{OperationID: operationID})
    return err
}

// 3. pure serialization
func buildDeleteArguments(input DeleteInput) []string {
    return cli.NewCommandArguments("playroom", "delete").Positional(input.Name).
        Str("--playhouse", input.Playhouse).
        Add("--yes").
        Str("--wait-timeout", input.WaitTimeout).
        Flag("--force", input.Force).
        Flag("--no-wait", input.NoWait).
        Flag("--force-install", input.ForceInstall).
        Build()
}
```

`--yes` is unconditional there because the GUI has already taken a typed
confirmation. Running the real command keeps the whole delete path intact —
`known_hosts` and ssh-config cleanup, idle node-pool scale-down, cache
clearing — none of which the GUI reimplements.

`lifecycle.go` groups delete, start and stop because they share a shape;
everything else gets its own file. `preview.go` in each package is one line per
command, wrapping the same builder the entry point uses.

Reads are the same shape with a decode on the end — `List` runs
`playroom list -o json` with no `OperationID` and unmarshals `Result.Stdout`.

Playhouse details read `clusters get <identity> -o json` and
`node-pools get --cluster <identity> -o json` for a cluster from the current
playhouse list. These reads require acloud 0.41 for JSON. With 0.40, the page
shows the playhouse summary and explains which details are unavailable. The app
minimum stays at 0.40. Cluster CPU and memory are configured capacity in cores and
MiB. A null node pool volume size leaves the provider default unreported.

## `config` — pickers without fzf

`config use-organisation` and `config use-context` look interactive, but fzf is
only how they obtain an argument when they have a terminal. Both accept the
value directly, and the picker is reached only when no argument was given _and_
stdout is a TTY.

So this package lists (`-o json`), and passes the choice as a positional. There
is nothing to embed and nothing to emulate — and a no-argument call in a
subprocess fails cleanly rather than hanging, because stdout is a pipe.

It is the worked example for every other fzf-backed command, should
`kubeconfig get/install` or `shell` ever be wanted.

## `terminal` and `auth` — the hand-off

`playroom connect` needs a real TTY and `auth login` waits on a browser
round-trip, so neither can stream into a pane.
`terminal.Open(emulator, arguments)` launches the identical command in
Terminal.app, iTerm or Ghostty.

Two details worth knowing:

**No AppleScript.** Driving a terminal with `tell application "iTerm"` needs
macOS Automation (TCC) permission, and until it is granted `osascript` blocks on
a consent dialog the GUI never shows — so the hand-off hung indefinitely instead
of failing. Terminal.app only appeared to work because that permission was
usually already granted. The command is written to a throwaway self-deleting
script and passed to `open -a`, which needs no permission and returns as soon as
the app has been asked to start. That is also what makes a missing emulator
surface as a real error.

**The command line prefers the bare name `acloud`**, so the user sees the
command they would have typed, and falls back to the absolute path of the
configured CLI binary when acloud is not on `PATH` — the normal case for someone who
only launches the GUI from Finder.

The emulator choice is a GUI concept and is never passed to acloud.
`TestTerminalChoiceIsNeverSentToTheCLI` asserts that.

**Port forwards** (`ConnectInput.Forwards`, `LocalForward{LocalPort, RemotePort}`)
become `-- -L <local>:localhost:<remote>` per forward, appended by
`buildConnectArguments`, so the preview matches the command. acloud passes
everything after `--` to `ssh`. The values are integers from 1 to 65535 and a
local port may appear once; `Connect` refuses anything else before a terminal
opens. No free-form ssh argument can get through. The forward lasts as long as
the session in the terminal does, because `ssh` is the process the terminal
runs. `ssh` only warns when it cannot bind a local port and keeps the session,
so `BusyLocalPorts` lets the GUI warn first: it tries to listen on
`127.0.0.1:<port>` (where `ssh -L` binds) and closes again.

## `local` — the documented exceptions

The only code here that does not go through a command. It is small on purpose,
and it lives in one package so the exceptions are easy to count.

|                    |                                                                                                   |
| ------------------ | ------------------------------------------------------------------------------------------------- |
| `session.go`       | cached playhouse, current user's email, logged-in check, acloud version                           |
| `images.go`        | a small, locally maintained catalog of image aliases                                              |
| `tools.go`         | a `$PATH` probe for tailscale and ssh                                                             |
| `theme.go`         | the remembered theme — the one write                                                              |
| `compatibility.go` | the acloud release these screens need and were verified against, and how the running one compares |
| `health.go`        | the health check screen's read-only checks, one typed result each                                 |

Tailscale discovery and its saved GUI-only path live in `backend/tools`. The
runner and terminal hand-off use its PATH setup, and `local.ToolStatuses` uses
the same resolver so the sidebar reports the executable commands will use.

`tools/vscode.go` finds the `code` launcher in the child process PATH, standard
package-manager locations and VS Code application bundles. When needed, the
runner appends its directory to the child process PATH and logs the discovery.
It preserves existing command choices and the configured Tailscale launcher. `FindVSCodeCommand`
returns the same launcher for the health check.

`health.go` runs six independent checks at the same time: acloud and its version
(the compatibility rules above), stored credentials, an SSH public key in
`~/.ssh/id_*.pub`, Tailscale installed and logged in (`tailscale status --json`,
skipped when the frontend says the playhouse does not use it), the chosen terminal's
app bundle, and the chosen editor: for VS Code the `code` launcher and the Remote -
SSH extension (`code --list-extensions`), for IntelliJ and WebStorm JetBrains Gateway
or the Toolbox App, which open acloud's `jetbrains://` link. Each check only reads,
every command it runs has its own timeout, and a check that cannot tell reports
`unknown`. A result carries a short explanation, a fix, an optional copyable command
and an optional `HealthAction` the screen can start itself. Tests drive each check
with fake commands and temporary folders.

`tools/t3code.go` owns the optional T3 Code preference, desktop-app metadata
checks and CLI discovery. The app's bundle identifier and executable are checked
without starting it. Its saved path is not currently consumed by connections or
the runner, and an invalid saved path never switches to another installation.

The config helpers read the CLI's YAML file on each lookup; they do not import
private config packages or retain a startup snapshot. The version helper runs
`acloud version`, tool probes inspect `PATH`, and image aliases are maintained
locally as a convenience. Custom image references are also accepted.
Only the remembered GUI theme is written here.

The theme is written because the native window background must be chosen in Go
before any JavaScript runs; the frontend's localStorage copy is too late. It
deliberately does not live in `~/.acloud.yaml` — that file is the CLI's.

`compatibility.go` is the one entry that describes the GUI rather than acloud.
`VerifiedAgainstAcloudVersion` is a hand-maintained constant — the release whose
flags and defaults someone last checked the screens against — and
`DescribeAcloudCompatibility` reports whether the running acloud is newer than
it. `MinimumAcloudVersion` is the oldest acloud that has every command the
screens run, and the same function reports a running acloud below it. Both stay
silent for any version they cannot parse, so a development build never warns its
own developer. Raise the verified constant when you have re-checked the screens,
not when the release number moves. Re-checking includes the commands the
screens show as text: run `make check-acloud-commands`
(see [ARCHITECTURE.md](ARCHITECTURE.md#coverage-and-its-limits)). The reasoning is in
[DECISIONS.md](DECISIONS.md).

The rule governing what is allowed in here is in
[ARCHITECTURE.md](ARCHITECTURE.md#what-may-bypass-the-cli). Read it before
adding anything.

## Forwarded environment variables

`local/environment.go` resolves only requested bare `--env KEY` entries and exposes
presence through `App.GetEnvironmentPresence`. By default it reads the app environment.
The optional login-shell source runs `$SHELL -l -c 'env -0'` with a three-second
timeout, once per presence check and again before creation. Shell failures log a
fixed message without output and block creation; there is no fallback source.
Empty values count as set. Inline `KEY=VALUE` entries bypass this resolution.

Resolved values stay in Go memory and reach only the acloud child environment,
never arguments, previews or browser storage. The runner redacts them from output
and errors too. Missing keys require a matching `MissingEnvironmentConfirmed`
entry before creation, and are removed from the child's inherited environment.
`ReadVariablesFromLoginShell` selects the source; neither input becomes a CLI flag.

## Tests

The tests cover the public GUI contract without importing the private CLI:

**`arguments_test.go`** (per command package) — table tests over the builders. A bare
input emits the minimum, a fully-populated one emits everything, blanks are
dropped. These are the fastest way to pin down what a command should send.

**CLI parity is not checked here.** The embedded prototype walked the private
Cobra tree, but those tests are not present after the public split. Verify
supported flags against the CLI when changing a command.

**`runner_test.go`** — drives a fake binary through `WithExecutable`, covering
exit codes, streaming, cancellation and the kill delay without needing a real
acloud.

**`clitest/`** retains the prototype's `AssertFlagParity` and `FindCommand`
helpers. No current test supplies the private command tree to them.

**`terminal_test.go`** — the hand-off, without opening a terminal. `handOff` is
a package-level variable holding the real launcher, swapped for a recorder so a
test can assert _what would have been opened_. Same seam as `WithExecutable` on
the runner, and as `ConfigReader`/`ConfigWriter` in the CLI's own config code.

**`local/session_test.go`** — the config lookups, against a temporary file. The
CLI honours `ACLOUDCONFIG`, so `t.Setenv` points it at a temp path and the
developer's real `~/.acloud.yaml` is never read or written.

### Nothing in the test suite creates anything

No test here runs acloud, reaches a cluster, or opens a window, and that is a
property of the design rather than a rule anyone has to remember. The GUI's job
is to _build a command_, and building one is a pure function — so the tests that
matter are assertions about arguments. `buildCreateArguments` returns a
`[]string` and runs nothing, which is why `arguments_test.go` can pin exactly what
`playroom create` would send without a playhouse existing anywhere.

Where something genuinely has to execute, it executes against a stand-in:

| what is under test   | how it avoids doing the real thing          |
| -------------------- | ------------------------------------------- |
| argument builders    | pure functions — nothing to avoid           |
| `Runner.Run`         | `WithExecutable` points it at a fake binary |
| `terminal.Open`      | `handOff` swapped for a recorder            |
| `local` config reads | `ACLOUDCONFIG` points at a temp file        |

If you find yourself needing a real playroom to test something, that is usually
the signal that behaviour has leaked out of the CLI and into the GUI — which is
the thing [ARCHITECTURE.md](ARCHITECTURE.md) exists to prevent.

The frontend has a matching test; see
[ARCHITECTURE.md](ARCHITECTURE.md#staying-in-step-with-the-cli) for how the two
halves fit together.

## Naming

The house rule — a function name is a short sentence about what the caller gets
— is written up in [FRONTEND.md](FRONTEND.md#naming), and it applies here too
with one adjustment: **Go names are judged at the call site.** `cli.Run`,
`playroom.Delete` and `local.IsLoggedIn` are already sentences because the
package qualifies them, and expanding them only stutters. It is the unexported
helpers, which have no package prefix, where the rule earns its keep —
`rejectArgumentsTheGUIMustNeverRun` rather than `validateArgs`,
`pathToOwnExecutable()` rather than `binary()`.

The shortcut for finding the name: the tests here are already written that way,
so name the function the way you named its test.

**Receivers are their type in lowerCamelCase.** `func (commandArguments
*CommandArguments) Positional(...)`, `func (runner *Runner) Run(...)`, `func
(app *App) ListPlayrooms(...)`. This is deliberately not Go's usual one-letter
convention: `a.arguments` tells a reader nothing that `commandArguments.arguments`
does not. The rule is mechanical, so there is nothing to decide per type — and
where the receiver would shadow its own type, the type is what gets renamed
(`capture` became `boundedBuffer`, `recorder` became `eventRecorder`).

**Parameters, locals and fields follow the same rule** — `data` not `p`,
`options` not `opts`, `mutex` not `mu`, `workingDirectory` not `wd`. What stays
short is the genuine idiom only: `ctx`, `err`, `ok`, `got`, `want`, and `i` as
a loop index.

The full rule, including its TypeScript half, is in
[FRONTEND.md](FRONTEND.md#the-same-rule-for-everything-else-you-name).

## Adding a command

1. New file in `playroom/` or `playhouse/`: the input struct, the entry point,
   the argument builder. Copy the shape above.
2. `Preview<Name>` in that package's `preview.go` — but only if the UI has a
   surface to show it on. Start and stop have none, so they have none.
3. A method on `App` in `app_playroom.go` or `app_playhouse.go`. Keep it a
   one-liner; behaviour belongs in the backend, and the backend defers to the
   CLI.
4. Regenerate bindings:
   `make build`.
5. Wire the UI, and give it a way in — a button, a menu entry, a route.
6. Table test in `arguments_test.go`, and verification against the supported CLI.
7. Account for every field in `input-coverage.spec.ts`.

Adding a _flag_ to an existing command is shorter; that checklist is in
[ARCHITECTURE.md](ARCHITECTURE.md#adding-a-cli-flag).

Step 5 is the one that is easy to skip and impossible for the tests to catch.
The Play dialog wired every field it had, passed everything, and shipped with no
button that opened it.

`App.GetAppVersion` returns the version supplied at desktop launch. Release builds
use the injected version; local launches log their use of the existing configured
development version. Room details use this metadata in Copy details.

## Desktop notifications

`run.go` registers Wails notification and Dock services next to `App`.
`app_notifications.go` exposes thin `SendDesktopNotification` and `SetDockBadge`
methods. Notification permission is checked at delivery and requested at most
once per app session, only while unfocused. A second focus check after permission
prevents an alert after the user returns. Native errors reach the frontend log;
they never change the result of an acloud command. Zero removes the Dock badge.
A notification click restores and focuses the main window, then emits its opaque
target to the frontend, which checks the original selection before navigating.

## Menu bar

The tray uses black-and-alpha 44×44 template PNGs (22 pt at @2x): normal,
busy (dot), and failed (exclamation mark). `describeMenuBarIcon` considers only
`Mine` rooms while signed in with a selected, loaded playhouse. The frontend
sets `Mine` only when a reported owner exactly matches the signed-in user;
unreported ownership does not count. Failed beats busy, including a failed room
with a running task. Creating, starting, deleting, or any running task is busy;
no-host and unknown alone do not change the icon. Failed follows the room list
and does not clear when the menu opens. `menuBar` retains the tray and calls
`SetTemplateIcon` only when the state changes. No label is added; the ineffective
macOS tray tooltip is removed.

`menu_bar.go` adds one system tray icon (`internal/gui/assets/menu-bar-icon.png`, a template
image) with a menu built from `MenuBarRooms`, which the frontend sends through
`App.SetMenuBarRooms`. An unknown status or a room without a name is refused.
A port link that is not `http://` or `https://`, or forwarded ports on a room
whose ports are not reported, are refused too. `describeMenuBar` turns the list
into rows: a playhouse submenu, then each room as a submenu.
The playhouse submenu uses `Playhouses` and `PlayhousesLoaded` to distinguish an
unread list from an empty one. Plain action items use `SetChecked` for the current
playhouse, so a refused switch cannot tick another item before validation.
`switch-playhouse` requests carry the target slug to the frontend without showing
the window. A coloured status dot
precedes each room's `name — status` label. `menuBarStatusToneOf` mirrors the room
card's `STATUS[status].tone` (`status.ts`) and shows a running task as busy. The
dots are `internal/gui/assets/menu-bar-status-<tone>.png` (32×32 px at 144 dpi, so 16 pt), set
with `MenuItem.SetBitmap` on a `NewSubMenuItem` row. They are not template images,
so they keep their colour in light and dark menus. The submenu starts with the
room's facts: status (or the running task), connection, SSH host, one row per
forwarded port and age; a fact that is not reported says so. Clicking the host
copies it (a `tunnel` host gets no row), clicking a port opens its link or, without
one, copies the port number; other facts are disabled text. After a separator, a
Ready room offers Connect, Open in editor and Stop and a Stopped room offers Start;
rooms with a running task get no actions. Every other room then ends, after a
separator, with Copy SSH command (a `copy` request carrying `MenuBarRoom.SSHCommand`,
which the frontend builds so Go never knows the `playroom-` alias; tooltip "Works
after the first Connect or Open.") and Create similar (a `create-similar` room action
for the frontend). Open Acloud Playrooms, New Playroom and
Quit follow. `routeMenuBarRequest` shows the window, quits, copies
(`app.Clipboard.SetText`) and opens links (`app.Browser.OpenURL`) natively, so they
work while the window is hidden; it sends New Playroom through the existing
`menu:action` event and emits room actions as `menu-bar:action` for the frontend
to run.

`App.SetKeepRunningInMenuBar` stores the Settings switch and whether a choice
has been made. An unanswered false asks on the first close; true hides, and an
answered false closes normally. `WindowClosing` cancels immediately for an
unanswered choice and starts a goroutine that shows a native question with
**Keep running** (default), **Quit** and **Cancel**. Duplicate closes do not open
another question. Native callbacks only send to a buffered channel; neither the
close hook nor a callback waits for the frontend on the main thread.

`window_close.go` emits `window:close-choice` after an answer and waits off the
main thread for the frontend to save and acknowledge it through
`SetKeepRunningInMenuBar`. Only a matching, explicit choice acknowledges the
answer. Keep running hides through `dockWindow.hide`; Quit calls `app.Quit`.
If no matching acknowledgement arrives within five seconds (including a dead
frontend or unavailable storage), it logs an error and quits; the answer may
remain unsaved and be asked next time. Cancel or an unknown dialog response
leaves the window open and the choice unanswered. An unanswered native dialog
keeps the window visible while awaiting the user. Before the frontend has ever
sent its preferences, close exits normally so a failed frontend startup cannot
trap the app. ⌘Q and the menu bar Quit directly destroy the application through
Wails' `app.Quit`, bypassing the window close question.

While Keep running is on, closing hides the window and Dock icon instead of
closing it, so the app and its Angular state keep running.
The app also leaves ⌘Tab while hidden. Opening from the menu bar, a notification,
a deep link or Finder/Spotlight (`ApplicationShouldHandleReopen` with no visible
window) restores the Dock icon and the last badge count, then shows, restores
and focuses the window. It only un-minimises (`restoreMainWindow`), because Wails'
`Restore` also leaves full screen, so a window hidden in full screen returns in
full screen. There is no separate Dock icon setting.
`App.ShowMainWindow` lets the frontend bring the window back for a failure.

`dock_window.go` serializes window visibility and badge changes. Badge updates
while hidden are remembered without calling the native Dock service. Wails'
Dock calls synchronously dispatch to the macOS main queue, so they must run off
the main thread: Wails dispatches `WindowClosing` hooks on Go goroutines, and
`showMainWindow` starts a goroutine even for native notification callbacks.
The dummy preview has no native Dock behavior and needs no new fixtures.

## Evening stop scheduler

`local/schedule.go` owns the clock-injected schedule and observation state.
`app_schedule.go` ticks it every 30 seconds for the frontend-selected current playhouse,
using the CLI's own-room list and a matching current-user identity. Only reported
Ready rooms qualify. It re-reads ownership and context/organisation before each
stop, then uses `App.StopPlayroom` with an operation ID so normal CLI events
record the command in Activity. In-app scope switches serialize with these
checks; an external CLI changing configuration concurrently is still subject to
the CLI's normal owner guard. Unknown ownership or status never authorizes a stop.

`gui-schedule.json` in the GUI's acloud configuration directory saves the typed
settings and context/organisation/user/playhouse/room opt-outs with an atomic
rename. Invalid or unreadable preferences are reported and scheduling is disabled;
no replacement file is silently written. Snooze, tonight's exemption, delivered
notice IDs and idle observations stay in Go memory across webview reloads and
end with the app session. Notice actions expire, cannot be replayed, and never
switch scope to find a room. Explicit Stop revalidates ownership, including for
idle reminders on rooms exempt from automatic stops.

A wall-clock gap over 90 seconds crossing a deadline is treated as a missed stop
(including across midnight). Clock gaps from slow or failed reads also take this
conservative path. Native notifications reuse the notification permission service
and registered action categories. Notification failures are logged; in-app
reminders remain available. The scheduler does not use OS scheduled delivery or
wake the Mac. Tests inject time and use fake commands and notification services.

## Open at login

`app_login_item.go` exposes `GetOpenAtLogin` and `SetOpenAtLogin`.
`GetOpenAtLogin` returns an `OpenAtLoginState` (on, off, requires-approval,
not-reported) and never an error; an unavailable or unreadable service is
not-reported with one log line. Wails reports a login item that waits for
approval as not enabled, so `login_item_status_darwin.go` reads the
`SMAppService` status for that case. They call
Wails' `app.Autostart` through the small `desktopLoginItem` interface, so tests
use a fake and never register a real login item. macOS keeps the state; nothing
stores it. The bundled app uses `SMAppService`; unbundled dev builds get a LaunchAgent plist in `~/Library/LaunchAgents`
(named after the bundle ID, or `wails.autostart.acloud-playrooms`). Turning it
on passes `--launched-at-login`, which only the LaunchAgent can carry. Turning
the switch off removes the plist again, also for a dev build.

Wails loads that LaunchAgent at once and it has `RunAtLoad`, so turning the
switch on starts the executable a second time. `single_instance.go` sets Wails'
`SingleInstance` with an ID per executable path (`singleInstanceID`), so a dev
build and the installed app still run side by side. A second copy of the same
executable sends its arguments to the running app and exits before it creates a
window or menu bar icon. The running app ignores a `--launched-at-login` launch
and shows its window for any other (`handleSecondLaunch`). When the second copy
carries an `acloud-playrooms://` argument, the running app opens that link through
the same `deepLinkDelivery` as a first launch with a URL; a request that arrives
before the window exists is queued and delivered by `setHandlers`.

`run.go` creates the main window with `Hidden: true`.
`startMainWindowUnlessLaunchedAtLogin` (`login_launch.go`) shows it after the
first page load, the moment Wails would show it, unless the login item started
the app: the argument above, or the launch Apple Event's
`keyAELaunchedAsLogInItem` flag for `SMAppService`. `login_launch_darwin.go`
reads that flag in an `NSApplicationDidFinishLaunchingNotification` observer,
because the event is only current while AppKit finishes launching.
`mainWindowStart` waits for both the page load and the check, in either order,
and decides once, so a later reload never shows a hidden window. For a login
launch it also hides the Dock icon through `appService.dockWindow` (off the main
thread), so the app only lives in the menu bar; `showMainWindow` restores the icon.

## Deep links

`build/darwin/Info.plist` registers the `acloud-playrooms` URL scheme. `run.go`
receives Wails `ApplicationLaunchedWithUrl` events, brings the window forward and
forwards their URL as `deep-link:open`. `deepLinkDelivery` queues launch URLs
until Angular emits `deep-link:ready`, then delivers each once in order. Parsing,
scope checks and routing live in the frontend; receiving a URL runs no command.

## Playroom templates

`local/templates.go` validates version-1 template files and atomically replaces
`gui-templates.json` in the app's acloud configuration directory, with private
file permissions. A missing file is an empty list; unreadable or invalid files
are reported. `App` exposes read/save and native JSON export/import dialogs.
Import returns validated templates for merging; duplicate names refuse the
whole merge. Cancelled dialogs change nothing. This is local GUI data with no
CLI equivalent; creation still runs the normal acloud command.

## GitLab project search

`tools.SearchGitLabProjects` finds `glab` (also in the Homebrew paths, since the
app starts without the shell's PATH), reads the logged-in host from `glab auth
status`, and runs one read-only `glab api projects?membership=true&search=…`.
It returns `Available: false` with a message naming the fix when `glab` is missing
or logged out. glab keeps its own login; the token is never read. See the
decision on read-only extras.

`tools.ListGitBranches` reads the branches of one clone URL through whichever of
`glab` or `gh` is logged in to that URL's host (default branch first, first 100
branches). Any other host returns `Available: false` with no message.

## Version checks

`local/updates.go` reads the public app release from a fixed GitHub API endpoint.
It sends no user data, authentication or cookies; its User-Agent is the generic
`desktop-version-check`. Redirects are refused and the request times out after
five seconds. Attempts and results persist in the operating system cache under
`acloud-playrooms/updates.json` for 24 hours, including failed attempts. Network
failures stay out of the UI and log once per daily attempt. If persistence fails,
the logged fallback is a session cache. Disabling app checks skips GitHub entirely.

Only an acloud binary resolved into Homebrew's `Caskroom/acloud` (stable) or
`Caskroom/acloud-beta` (beta) is eligible. The cask is read from the resolved path
on every check, so `AcloudChannel` (`stable`, `beta` or `unknown` when Homebrew did
not install it) is always current, and switching channel drops the cached version
instead of keeping the other channel's notice for a day. The installed cask is
checked with `brew outdated --cask --json=v2 avisi-cloud/tools/<cask>`. This direct,
read-only local command has a five-second timeout, with Homebrew auto-update and
analytics disabled. The notice reflects Homebrew's existing metadata, not a remote freshness
guarantee. The app never installs an update or switches channel; the notice
only shows the `brew uninstall` and `brew install` commands for the user to run. Version comparisons accept numeric
major/minor/patch releases, optional `v`, build metadata and prerelease ordering;
unreadable versions remain unknown and produce no update notice.
