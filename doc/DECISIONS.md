# GUI decisions

> Historical context: entries dated before the public split describe the embedded GUI prototype. This standalone app executes the installed CLI and does not import private CLI packages. Read [ARCHITECTURE.md](ARCHITECTURE.md) for the current contract; older decisions remain here to preserve their reasoning.

Decisions that shaped the GUI, and the ones still open. Each entry says what was
chosen and why, so the reasoning survives the person who had it.

Mechanics live in [`ARCHITECTURE.md`](ARCHITECTURE.md); this file is about the
choices behind them. Most entries exist because something was tried and did not
work, so an entry is usually cheaper to read than the mistake is to repeat.

**Open questions come first.** Everything under _Settled_ is decided — if one
looks wrong, raise it rather than quietly changing course, and if you do change
it, update the entry.

## Contents

- [Playroom template file format](#playroom-templates-use-a-strict-versioned-json-file)

**Open — revisit these**

- [A settings file replaces, it does not merge](#a-settings-file-replaces-it-does-not-merge)
- [The GUI knows which API key an image needs](#the-gui-knows-which-api-key-an-image-needs)
- [Open at login starts in the menu bar](#open-at-login-starts-in-the-menu-bar)

- [A hidden window refreshes the room list slowly](#a-hidden-window-refreshes-the-room-list-slowly)
- [Ask once before closing into the menu bar](#ask-once-before-closing-into-the-menu-bar--2026-12-11)
- [The menu bar icon reflects only owned rooms](#the-menu-bar-icon-reflects-only-owned-rooms)
- [The menu bar shows the frontend's room list](#the-menu-bar-shows-the-frontends-room-list)
- [Git repositories are checked before creation](#git-repositories-are-checked-before-creation)

- [Forwarded variables can come from the login shell](#forwarded-variables-can-come-from-the-login-shell)
- [Git tokens are passed only with device-local consent](#git-tokens-are-passed-only-with-device-local-consent)

- [Port links require a reported tailnet hostname](#port-links-require-a-reported-tailnet-hostname)
- [The health check judges Tailscale use from room hosts](#the-health-check-judges-tailscale-use-from-room-hosts)

- [Working in leads to setup only when signed out](#working-in-leads-to-setup-only-when-signed-out)

- [Embedded terminal for interactive commands](#embedded-terminal-for-interactive-commands)

**Settled**

- [Find mine in all playhouses reads one playhouse at a time](#find-mine-in-all-playhouses-reads-one-playhouse-at-a-time--2026-12-25)
- [The sidebar becomes an icon strip below 1100px](#the-sidebar-becomes-an-icon-strip-below-1100px--2026-12-25)
- [Yours and Colleagues replace Mine and Group by owner](#yours-and-colleagues-replace-mine-and-group-by-owner--2026-12-24)
- [Idle stops come from acloud](#idle-stops-come-from-acloud--2026-12-24)
- [Evening stops run inside the app](#evening-stops-run-inside-the-app) (replaced by acloud's idle stop)
- [Create and Defaults share resource stops](#create-and-defaults-share-resource-stops)

- [`glab` and `gh` are read-only extras](#glab-and-gh-are-read-only-extras--2026-12-12)
- [Signing in to a playhouse again](#signing-in-to-a-playhouse-again)

- [Checked against acloud 0.42; the minimum stays 0.40](#checked-against-acloud-042-the-minimum-stays-040--2026-12-20)
- [Releases are tagged by hand and published by GoReleaser](#releases-are-tagged-by-hand-and-published-by-goreleaser--2026-11-03)
- [acloud 0.40 is the minimum: the default connection path](#acloud-040-is-the-minimum-the-default-connection-path--2026-11-02)
- [Playhouse edits run `playhouse update`; acloud 0.39 is the minimum](#playhouse-edits-run-playhouse-update-acloud-039-is-the-minimum--2026-10-23) (superseded: the minimum is now 0.40)
- [A reload serves `index.html` for Angular routes](#a-reload-serves-indexhtml-for-angular-routes--2026-10-22)
- [Public GitHub checks and automated releases](#public-github-checks-and-automated-releases--2026-09-18)
- [Windows packaging removed; macOS only in the tree as well as the prose](#windows-packaging-removed-macos-only-in-the-tree-as-well-as-the-prose--2026-09-12)
- [The GUI names the acloud version it was verified against](#the-gui-names-the-acloud-version-it-was-verified-against--2026-09-12)
- [The Defaults screen affects what the GUI creates](#the-defaults-screen-affects-what-the-gui-creates--2026-08-21)
- [The CLI is the only source of truth](#the-cli-is-the-only-source-of-truth--2026-08-14)
- [Status may refresh directly; listings may not](#status-may-refresh-directly-listings-may-not--2026-08-21)
- [There is no Retry, because there is no `playroom retry`](#there-is-no-retry-because-there-is-no-playroom-retry--2026-08-21)
- [Output is captured always, shown on request](#output-is-captured-always-shown-on-request--2026-08-14-revised)
- [Displayed commands are redacted](#displayed-commands-are-redacted--2026-08-14)
- [The GUI replaces fzf pickers, not the commands behind them](#the-gui-replaces-fzf-pickers-not-the-commands-behind-them--2026-08-14)
- [Switching organisation writes to the user's config](#switching-organisation-writes-to-the-users-config--2026-08-14)
- [Dangerous flags are exposed, not hidden](#dangerous-flags-are-exposed-not-hidden--2026-08-14)
- [macOS only, and honest about it](#macos-only-and-honest-about-it--2026-08-14)
- [Previews are generated by the backend](#previews-are-generated-by-the-backend--2026-08-14)
- [`play` is not in the GUI](#play-is-not-in-the-gui--2026-08-22)
- [The CLI reference is generated](#the-cli-reference-is-generated--2026-08-14)

**Historical** (prototype-era; the code they describe is not in this repository)

- [Root flags](#root-flags)
- [Concurrency](#concurrency)
- [The GUI re-reads the CLI config on every lookup](#the-gui-re-reads-the-cli-config-on-every-lookup--2026-09-12)
- [Commands run as a subprocess of ourselves](#commands-run-as-a-subprocess-of-ourselves--2026-08-14)
- [GUI module and launch command](#gui-module-and-launch-command--2026-09-11)

---

## Open — revisit these

### The GUI knows which API key an image needs

Easy create says whether the image's API key is passed. acloud does not report
which key an image reads, so `shared/data/images.ts` keeps a typed table: the
aliases `claude-code`, `claude-code-rootless` and `claude-code-dind` map to
`ANTHROPIC_API_KEY`, mirroring the aliases in `backend/local/images.go`.
`apiKeyOfImage` matches an alias exactly. A registry path, a tag or any other
alias has no known key, and the line stays away rather than guessing from the
name. The table is a second place to update when an image is added or changes
its tool. It should move to the image catalog, or to acloud itself, so the GUI
reads the key instead of keeping a copy. Revisit when acloud reports it.

### A settings file replaces, it does not merge

**Export settings…** writes the Settings screen's preferences,
the saved tool paths and only the `playroom config` defaults whose source is
`config`. Values from `cache` or built-ins are left out, so a new Mac keeps
following its own built-ins. Credentials, tokens and environment variable values
have no field in the file. Templates and remembered choices (last editor,
terminal, pinned rooms) are not included.

**Import settings…** treats the file as the whole picture: a configured default
missing from the file is unset, and an empty tool path returns to automatic
lookup. Every change is listed (current → new) before anything runs. Changes
apply in that order and stop at the first failure, which is named; earlier
changes stay applied. Favourite repositories use an optional version 1 key: an
explicit list replaces the current list (including an empty list); older files
without the key preserve favourites. This additive field needs no version bump
and keeps existing exports importable. Version 1 refuses other unknown or missing keys, other versions
and defaults the running acloud does not know. Revisit if teams want to share a
partial file, such as defaults only.

### The create drawer is quiet and Advanced has five steps

Explanations sit behind ⓘ tooltips instead of hint lines, and the command is behind
the footer's arrow, because users found the drawer bloated even though every
function worked. Advanced steps follow what a person thinks about (Inside, Size and
files, Access, Safety, Review), not the CLI's flag groups, so repositories no
longer sit under "Forwarding". The tabs have no numbers, because Create works on
every tab and numbers say "walk through these". Review lists what is inside, what
differs from your defaults and **When creating** (wait, sign in again), which is how
the command runs and not a setting of the room. A step's dot and Review rows come
from the same comparison with your defaults as the Easy count. The name stays on
the Inside step because it is required and has no other home. The disposable home
folder is under Size and files, next to disk, because it is about your files.

### Playroom templates use a strict versioned JSON file

Templates are local GUI data in `gui-templates.json`, with the shareable shape
`{ "version": 1, "templates": [{ "name": "Web", "options": { … } }] }`.
Version 1 requires every option field and refuses unknown fields, unsupported
versions, environment values and duplicate names. Export contains one template;
import may contain several and merges only when every name is unique. Nothing
is overwritten or silently dropped. Revisit migration when version 2 is needed.

Options mirror the create form, excluding room identity, playhouse, SSH key and
privileged acknowledgement. Saving strips inline environment values to keys;
applying requires acknowledgement again. Copy paths and repository URLs remain
as entered, so review them before sharing. Playhouse capabilities are not
reported by the list command: the CLI owns their validation at create time and
its refusal is shown through the existing failure path.

### Open at login starts in the menu bar

Settings → General → Open at login uses Wails' `app.Autostart` rather than our
own `SMAppService` cgo or our own LaunchAgent. It picks
`SMAppService` for the bundled app, which lists the app under System Settings →
General → Login Items, and a LaunchAgent for dev builds. macOS owns the state: the switch asks it each time and the value
is not in the cache or the settings file, so a change in System Settings shows.
The state is on, off, requires approval (macOS holds the item until the user
approves it in Login Items) or not reported (macOS could not be read).

A login launch starts with the window hidden; only the menu bar icon shows. The
window is created hidden and shown after its first page load, unless the login
item started the app. The LaunchAgent passes `--launched-at-login`;
`SMAppService` cannot pass arguments, so the launch Apple Event's
`keyAELaunchedAsLogInItem` flag is read while AppKit finishes launching. A normal
launch looks the same as before. Wails still activates the app at launch, so a
login launch may take focus without showing a window.
Unless the launch is confirmed as a login item, a missing first page load after
five seconds (including a failed navigation) or a missing login check two seconds
after page load shows the window with a logged fallback; unknown launch reasons
are treated as normal launches.

On the LaunchAgent path Wails loads the agent right away and it has `RunAtLoad`,
so turning the switch on starts the app a second time. Wails' single-instance
guard ends that copy: the running app keeps running, ignores a login item
launch, and shows its window for any other second launch. The guard is per
executable path, so a dev build can still run next to the installed app; a
second copy of the same executable no longer opens its own window.

Revisit if the Apple Event flag is not set for `SMAppService` launches, if the
settings file should carry the value.

A second launch that carries an `acloud-playrooms://` link opens it in the running
app. A login launch hides the Dock icon along with the window, and showing the
window later brings it back. Reopening only un-minimises the window, so a window
hidden in full screen comes back in full screen. A hide that was requested before
the latest show is dropped, so a show right after a login launch keeps the Dock icon.

### A hidden window refreshes the room list slowly

A hidden window reports `document.visibilityState` `hidden` and keeps its timers
running (#170), so the room list keeps refreshing from the frontend while the
window is hidden: every 30 seconds while a room changes state or a started room
has not settled, every 5 minutes otherwise. That keeps the menu bar current and
lets "ready" notifications arrive, without spending `acloud` calls at the
visible rate on a list nobody looks at. Screen-only polls (room detail,
playhouse list) skip their ticks while hidden. Go still runs no list of its own
for the menu bar.

Revisit if the delays feel too slow in the menu bar, or if the Wails desktop
build turns out to throttle hidden timers.

### Ask once before closing into the menu bar — 2026-12-11

Issue #182 replaces #71's “off by default” closing rule: on the first close,
ask **Keep Acloud Playrooms running in the menu bar?**, with **Keep running** as
the default and **Quit** as the other answer. The existing Settings switch stays.
Keep the boolean setting and add a device-local `keepRunningInMenuBarChoiceMade`
marker rather than changing the settings-file format. An existing `true` is an
explicit choice; an existing `false` or missing value asks once because older
cache writes stored defaults as well as deliberate choices. Both answers and
subsequent Settings changes mark the choice made. Cancel or an unknown response
leaves the window open and does not record an answer.

Use a native dialog from a goroutine after cancelling the close hook, so asking
never blocks the hook or waits for frontend work on the main thread. The dialog
can ask even if Angular has stopped responding. After an answer, Angular saves
and acknowledges the existing setting before Go hides or quits. If that
acknowledgement never arrives, log and quit after five seconds, allowing another
question next launch if the answer was not saved. Before preferences have ever
arrived, a close exits normally to keep failed startup escapable. Explicit Quit
and ⌘Q bypass the question. Keep running continues to use the Dock hide path
from #174; restoring the window is unchanged.

Export only the On/Off setting. A reviewed import that changes it counts as a
choice; an unchanged import makes no hidden change to the choice marker.

### The menu bar icon reflects only owned rooms

Only the signed-in user's own rooms in the selected, loaded playhouse affect the
tray icon. Ownership must be reported and exactly match the current user, using
the same comparison as Yours in the room list. Unreported ownership does not count.
Failed wins over busy, even when a failed room has a running task, and persists
until the room list changes. Busy means creating, starting, deleting, or a running
task (including stopping). No-host and unknown alone leave the icon normal.
Signing out, clearing the playhouse, or awaiting its list resets the icon.

Use black-and-alpha template shapes: a dot for busy and an exclamation mark for
failed. Wails keeps the macOS template flag, so colour cannot signal these states.
There is no text label, animation, or extra room polling; update the icon only
when its state changes.

### The menu bar shows the frontend's room list

The menu bar icon lists the rooms the frontend already holds; Go does not run
`playroom list` a second time. With Keep running in the menu bar on, closing the
window hides it rather than destroying it, so the webview and the room list keep
running. While hidden, the app leaves the Dock and ⌘Tab. Opening from the menu
bar, notifications, deep links, Finder or Spotlight brings back the Dock icon
and its latest badge count, then shows, restores and focuses the window. This
always follows window visibility while Keep running is on; it has no separate
switch. The menu bar icon stays available.

What a hidden WKWebView does was checked on 2026-12-11 (macOS 27.2) with a bare
WKWebView in a window hidden by `orderOut:`, the call Wails' `Hide` makes:
`document.visibilityState` turns `hidden` and `visibilitychange` fires. Timers
keep running for the 3.5 minutes measured: a 1-second interval slows to about 2
seconds, 10- and 60-second timers stay within about a second. Scripts run from
native code, the way Wails delivers Go events, still run. The room list refreshes
at the slower hidden-window rate described in
[A hidden window refreshes the room list slowly](#a-hidden-window-refreshes-the-room-list-slowly).
This has not been repeated in the Wails desktop build yet.

The list is as fresh as the frontend's last read; nothing polls just for the
menu bar, with one exception: the Tailscale row. While the current playhouse
uses Tailscale (judged as in the health check: a listed room with a `.ts.net`
host), Go runs `tailscale status --json` every 30 seconds, plus once when the
row first appears, and rebuilds the menu when the state changes. It is a local
command, not an `acloud` call. The timer stops when the playhouse stops using
Tailscale, and the row disappears with it. The account, context and
organisation rows come from what the frontend already holds. Connect runs without the dialog, using the choices the dialog would
open on. The icon is always shown; only closing behaviour has a switch.

Revisit if the Wails desktop build behaves differently from the check above, if
the list needs to refresh on its own while nothing is changing, or if people ask
to hide the menu bar icon or keep the Dock icon while the window is hidden.

### Git repositories are checked before creation

Each `--git` entry is split as acloud splits `URL[@REF]`: the last `@` after
`://` starts the ref. acloud forbids credentials in the URL, so
`https://user@host/repo` would be cloned from `https://user`. The create drawer
explains such an entry, an SSH remote (acloud skips it with a warning), a
non-HTTPS URL and a URL without a repository path inline, and blocks Create
until it is fixed, so the room does not start without its clone.

The token hint is a hint, not a block, because a public repository needs no
token. It shows for GitLab hosts (a host containing `gitlab`) without
`GITLAB_TOKEN`, and for `github.com` without `GITHUB_TOKEN` or `GH_TOKEN`. acloud
clones every repository with the first of `GITLAB_TOKEN`, `GITHUB_TOKEN`,
`GH_TOKEN` that is forwarded, so the hint also names a forwarded token that is
the wrong one for the host. Other hosts get no hint: their token is unknown.

The last ten repositories of successful creates are kept in the cache without
ref or credentials, and offered through a native `datalist` rather than a new
picker. Revisit if the hint proves noisy for public repositories, or if acloud
starts reporting which token a host needs.

### Forwarded variables can come from the login shell

Settings offers **Read variables from my login shell**, off by default. When on,
each debounced environment presence check and each create reads `$SHELL -l -c
'env -0'` with a three-second timeout. This executes the user's login startup
files; shell configuration determines which variables are exported. It does not
source interactive-only files separately. Failures block creation with a remedy,
log only a fixed failure message, and never fall back silently to the app environment.

The create drawer shows only Set / Not set for bare keys. Values stay in backend
memory and enter only the acloud child environment so credentials cannot enter
previews, activity, bindings or localStorage. Empty values count as set. Creation
rechecks presence and refuses any newly missing key unless that specific key was
confirmed; the preview stays `--env KEY`. Inline assignments keep the command-line
warning and the existing session-only draft behavior. The update command has no
environment input.

Revisit if supported shells need another startup mode or repeated startup proves
slow; caching secret values or sourcing extra files is not implicit consent.

### Git tokens are passed only with device-local consent

Settings → Playrooms offers **Pass my GitLab/GitHub token to new playrooms**,
off by default. The warning names the personal token's full rights and recommends
a separate GitLab `read_repository` token or fine-grained read-only GitHub token.
Consent stays on this device and is excluded from settings export/import.

Only an explicit Create checks token availability; creation rechecks it. The
backend finds `glab`/`gh` using PATH and the same absolute package-manager paths
as other tools, including Homebrew. It reads `gh auth token --hostname HOST` for
`github.com`; other remote hosts use glab's host-specific token. It detects
`glab auth token` support from `--help` only, otherwise checks `config get --help`
for `--host` and uses `glab config get token --host HOST`. Each command has a
three-second timeout. Missing tools, unsupported commands, failed reads and empty
tokens block creation with an install/login remedy or the option to disable this
setting; no command output is included in errors or logs.

Tokens extend the existing login-shell `Environment` in backend memory and enter
only the acloud child environment. Previews and activity commands contain bare
`--env GITLAB_TOKEN` / `--env GITHUB_TOKEN` keys; child output uses the existing
redaction path. Bindings expose only per-repository provider/status and a fixed
remedy. No token is stored, exported, or returned to the frontend. Manual KEY or
KEY=VALUE forwarding takes precedence, including `GH_TOKEN` for GitHub.

Multiple repositories on one host share one read. Different hosts of the same
provider are refused because they cannot share one host-specific token. Automatic
forwarding is also refused when it would introduce multiple clone-token keys:
acloud selects the first forwarded clone token for all repositories. Create those
repositories separately or forward a token manually. Revisit when acloud supports
host-specific clone credentials; the app must not silently send one host's token
to another host.

### Port links require a reported tailnet hostname

The CLI listing does not report exposure. Until it does, room details enable
browser links only for a reported `.ts.net` MagicDNS host. Copy details identifies
those hosts as Tailscale and leaves other exposure values Not reported; an IP,
blank host or arbitrary DNS name cannot establish the exposure. This deliberately
leaves tailnet IP-only rooms unlinked. Revisit when the CLI reports exposure.

### The health check judges Tailscale use from room hosts

The health check checks Tailscale "only when the playhouse uses Tailscale", but no
command reports a playhouse's exposure. Following the port-link rule above, a listed
room with a `.ts.net` host means the playhouse uses Tailscale. The check is skipped
only when the selected playhouse's rooms were listed, at least one reports a host,
and none is a tailnet host. Without that evidence (no playhouse, no listing, or only
rooms without a host) the check runs, so a missing Tailscale is never hidden. Revisit
when the CLI reports the playhouse exposure or default connection path.

### Working in leads to setup only when signed out

The sidebar's Working in block sends a signed-out user to setup (the acloud step
when acloud is missing, the login step otherwise). Signed in without a playhouse,
it opens the playhouse chooser instead: setup's playhouse step cannot change
context or organisation, so someone in an organisation without playhouses would
have no way out there. Revisit if setup gains those pickers.

### Embedded terminal for interactive commands

**Status: chosen provisionally 2026-08-14, explicitly flagged for review.**

`playroom connect` and `auth login` need a real TTY, so they are handed to the
user's terminal (Terminal.app, iTerm, Ghostty) running the same command line the
GUI would otherwise have run.

The alternative is embedding a terminal in the app — xterm.js in the frontend
with a PTY (`creack/pty`) on the Go side — so those commands run in a tab inside
the GUI. That is a materially better experience and would make the GUI
self-sufficient, but it is a feature in its own right, and Windows PTY support
is its own project.

Hand-off was taken as the cheapest correct option, not as the end state. **This
should be confirmed or replaced deliberately.**

---

## Settled

### Find mine in all playhouses reads one playhouse at a time — 2026-12-25

You can forget a room that is still running in another playhouse, and the only
way to find it was to switch to each playhouse. A link beside **Yours** now lists
your rooms in the other playhouses of the organisation.

acloud has no call that lists rooms across playhouses: `playroom list` takes one
`--playhouse`, logs in to that playhouse and lists it, and `--mine` filters by who
you are. So the GUI runs it once per playhouse, one after the other, and only when
the link is clicked. One at a time because each read logs in to a different
playhouse and a burst of them would be slow and noisy; at most 25 playhouses, with
the number skipped said on screen, so a large organisation cannot start hundreds of
commands. Results are shown as they arrive, grouped by playhouse. A playhouse that
cannot be read (stopped, still provisioning, unreachable) says so with acloud's own
message and the others carry on; a playhouse that answers with nothing says "None
of yours", which is not the same as not knowing.

The playhouse you are in is left out (it is the list above), and so is a repeated
slug. Opening a result switches playhouse the way a deep link does, then opens the
room. The results belong to a context and an organisation, so they are dropped when
either changes, but not when you only switch playhouse. They are not kept across a
restart and nothing is read in the background.

Without a known current user there is no link, like there is no Yours: `--mine`
would have to guess.

### The sidebar becomes an icon strip below 1100px — 2026-12-25

At the 900px minimum width the sidebar took 265px, room names shrank to "api-…"
and the usage text wrapped one word per line, so a row grew taller than a card.
Below 1100px the sidebar is now a 64px strip of icons; from 1100px it is exactly
what it was. The window width alone decides: there is no setting, because a
preference would only be one more thing to find for a problem that goes away
when the window is wider.

The strip keeps the logo, the playhouse switch, Playrooms, the tool warning,
Activity, Notifications, Settings and the account. Every icon has a tooltip and
an accessible name; the text it replaces stays in the page, drawn as one pixel,
so a screen reader still reads "Playhouse playhouse-platform-dev, Switch
playhouse". What the strip has no room for as text (the acloud compatibility
warning, "Acloud not found", an available update) becomes an icon with a dot.
Things that only describe the preview (the Dummy data note) and the mascot are
left out.

With the sidebar collapsed the playhouse's name would be nowhere on screen, so
the Playrooms header shows it as a button with a chevron that opens the same
chooser. It only exists while collapsed. The other pages keep what they had:
room details named it in the breadcrumb until that was removed (2026-12-25), so
with the sidebar collapsed they do not show it.

The list puts the image and the age under the room name and drops the Image and
Age columns; the Image column's tooltip moved to the image, so a long registry
path is still readable in full. Usage is three small meters. Below 80% the exact
numbers are in the tooltip; from 80% the meter is amber and shows the percent,
the same limit as the cards. A metric without a known limit has no bar and says
its value, because a bar would be a guess. A long name wraps to a second line
before it is cut.

Owner and Ports left the list afterwards: every row under Yours is yours, and
the Colleagues rows already name the owner. Ports stay on the room details. The
Owner column returns only while acloud has not said who you are, because then the
one list mixes owners. A disposable room says so under its name (it used to say
"ephemeral" in the Owner cell).

### Yours and Colleagues replace Mine and Group by owner — 2026-12-24

The overview had two filter rows and 16 controls before the first room, your
rooms were mixed with everyone's by name, and **Mine** was off again at every
launch. It is now one line of controls (title, search, View, Create playroom) and
a second line with the status chips and the refresh time. **Yours** shows your
rooms as cards first, without touching a filter; **Colleagues** is a compact list
below it that can be folded, and the fold is remembered like the layout. This
replaces the Mine switch and Group by owner, so `groupByOwner` left the cache.

Colleagues' rooms have **Connect**; Stop, Edit and Delete sit in the ⋯ menu. Bulk
actions and Select playrooms still only cover your own rooms, so Colleagues' rows
have no checkbox. Search and the status chips filter both lists, and the chips
count every room.

When acloud does not report who you are the list stays one list and says nothing
about ownership: there is no Yours, because guessing would put someone else's
rooms under that name. A room whose owner is not reported belongs to Colleagues
for a known user.

Because the sidebar already shows the playhouse, the breadcrumb left this screen
(and later room details too). The requested totals moved to the Playhouses table,
under the room count of the playhouse in use, shown only once that playhouse's
rooms have been read. The shortcuts are shown on the controls they belong to
(`/` in search, `C` in Create playroom) and the legend is gone; the shortcuts
dialog stays. **Create playroom** is written the same way, and has the same
green, on the screen and in the drawer.

Colleagues' rows use the existing Connect. When one-click connect (#397) lands it
changes Connect itself, not this layout.

### Create and Defaults share resource stops

The create drawer and Defaults use one set of resource lists so the GUI offers
the same Kubernetes quantities in both places. The create sliders write only
supported stops when edited. Templates, drafts, copied rooms and CLI
configuration can carry other values, so opening the controls preserves those
values until a user changes them. Size presets are matched against the four CPU
and memory values so both create modes describe the same command.

### `glab` and `gh` are read-only extras — 2026-12-12

The repo picker in the create drawer is the first read outside `acloud`: it runs
`glab api "projects?membership=true&…"` to search the projects you belong to, and
`gh api --paginate "user/repos?affiliation=owner,collaborator,organization_member"` to search
the GitHub repositories you can reach (#295). The rules for both:

- **Only search, never write.** One read-only call per search; nothing is created, starred or changed on the server.
- **The tool keeps its own login.** The GUI never asks for or stores a GitLab or GitHub credential, and does not read the token (the one exception is the opt-in token setting of #296). Only the host the tool is logged in to is searched.
- **The inline search shows working sources (#308).** Only signed-in tools get a tab. When neither source can search, the dropdown shows the setup hint and the field still accepts URLs. It remembers the last source on this device and selects the first working source if the remembered source is unavailable.
- **The tools are found by hand.** The app starts without the shell's PATH, so Homebrew directories are searched too.
- **`membership=true`.** `glab repo list` alone lists only projects you own, which is none for most people.
- **`gh` lists, the app filters.** `gh search repos` and the search API need the owner and every organisation named, and a missing one silently hides repositories. The list of reachable repositories is read once, kept for two minutes, and filtered by the typed text in the app.
- **Branches use the same tools (#298).** A repository card gets a branch list when `glab` or `gh` is logged in to the host of its URL. One read per repository (`glab api projects/<path>/repository/branches`, `gh api repos/<owner>/<repo>/branches`, plus `gh api repos/<owner>/<repo>` for the default branch), the first 100 branches, filtered in the app. The default branch is listed first and marked; choosing it writes no `@ref`. Paste a URL with `@ref` to use a tag, commit or unlisted branch.
- Favourites are HTTPS clone URLs, so one list serves both sources; the picker shows the ones on the host being searched. They are included in exported settings. Existing cache favourites move once to a separate local repository settings store; the repository search and Settings share that list.

### Signing in to a playhouse again

**Status: settled 2026-11-21.**

Recognised authentication failures offer **Sign in to the playhouse again**.
It repeats the failed playroom command with the original input and
`--force-install`, rather than adding switches to every form. List, start,
stop, create, update, delete and connect use their existing backend fields.
The create drawer keeps its existing explicit option. `playroom open` has no
such flag, so it offers no forced retry. Playhouse list errors can refresh the
active playhouse session with `playroom list --force-install` before reloading.
Fix actions refuse if the user has changed playhouse or scope.

### Releases are tagged by hand and published by GoReleaser — 2026-11-03

A release is a pushed `v*` tag, as in `acloud-toolkit`. GoReleaser creates the
GitHub Release, writes its notes from the commits since the previous tag and
uploads the ZIP, DMG and checksums. The workflow then updates the cask in
`avisi-cloud/homebrew-tools`. This replaces Release Please, which proposed the
version in a release PR and owned the release notes and `CHANGELOG.md`. Both
tools wanted to create the release, and the team already knows the toolkit's
tag-and-publish flow.

The workflow now requires the Homebrew token and checks it before the build,
as the toolkit does, so a release cannot skip the cask without failing.
`generate-homebrew-cask.mjs` still writes the cask, because GoReleaser OSS
cannot write the `app` stanza a Wails `.app` needs. That stanza is a Pro
feature. Moving to GoReleaser Pro would let
`homebrew_casks` replace `generate-homebrew-cask.mjs`.

### Idle stops come from acloud — 2026-12-24

acloud 0.42.0-beta.3 stops idle playrooms in the playhouse itself. Its idle
reaper sees SSH and coding agent activity, and it works when the laptop is
closed. That was the condition for revisiting [Evening stops run inside the
app](#evening-stops-run-inside-the-app), so the app's own evening stop, idle
reminder, per-room "Keep running" switch and the `gui-schedule.json` file are
gone.

What the app does now: it shows each room's idle stop state from `playroom list`,
warns ten minutes before a stop of one of your own rooms with **Keep running 2
hours** (`playroom hold --for 2h`), and says when a room was stopped for being
idle. It never stops a room by itself. Keeping a room running is the hold (alpha
in acloud) or the idle timeout, both set through acloud.

Old settings files that still have an `eveningStop` section import without an
error (the section is ignored); export no longer writes it. An existing
`gui-schedule.json` is left on disk and no longer read. With an acloud older
than beta.3 nothing stops a room by itself; Settings → Notifications says to
update acloud. Revisit the hold wording when acloud's hold leaves alpha.

### Evening stops run inside the app

_Replaced by [Idle stops come from acloud](#idle-stops-come-from-acloud--2026-12-24): the app no longer has a scheduler. The reasoning below is kept as history._

The app owns a device-local evening stop schedule and remembers only connections
and editor opens it handed off itself. This helps with forgotten running rooms
without claiming to know SSH activity outside the app. Only the current
playhouse's own Ready rooms are eligible; unknown status or ownership refuses
an automatic stop. Per-room opt-outs are scoped to context, organisation, user
and playhouse, so a reused room name cannot inherit another scope's preference.

The Go scheduler survives webview reloads, but runs only while the app runs and
the Mac is awake. It uses local time and offers a warning ten minutes before the
deadline, a one-hour snooze, and an exemption for tonight. No launch agent, wake
request, cloud-side policy or CLI change is involved. Only device preferences
persist across app restarts; observation periods restart conservatively.

A deadline crossed during sleep is **never executed later automatically**:
conditions may have changed while the user was away. Instead, a missed-stop
notification offers an explicit Stop action that rechecks ownership and scope.
A wall-clock tick gap over 90 seconds also treats a delayed read as missed rather
than guessing that a late automatic stop is safe. Revisit if the CLI gains a
server-side scheduler or reliable connection activity.

### Checked against acloud 0.42; the minimum stays 0.40 — 2026-12-20

The screens were checked against acloud 0.42 (`v0.42.0-beta.2`): the credential
store, the HTTP proxy per playroom, playhouse layout 5, the playhouse list
fields, `config current-playhouse` / `use-playhouse` and `config view`. The
verified version is 0.42.0, so a 0.42 beta does not warn.

The minimum stays 0.40. Everything 0.41 or 0.42 added is feature-gated: a
screen that needs it says "Needs acloud 0.42 or later" instead of failing, and
`config current-playhouse` falls back to reading the yaml on an older acloud.

### acloud 0.40 is the minimum: the default connection path — 2026-11-02

acloud 0.40 lets a playhouse and a user choose the path `playroom connect` and
`playroom open` take when given no `--via`: `playhouse create/update
--default-via`, and the `via` key of `playroom config`. The GUI offers both, as
a select in both playhouse drawers and a Connection row on the Defaults screen.
The Connect dialog's blank choice is now called Default rather than Room default.

The minimum moved to 0.40.0 together with the verified version, for two
reasons. An older acloud rejects `--default-via`, which the drawers now offer.
And a `playhouse update` run by 0.39 rewrites the playhouse's settings without
the new key, silently dropping a default path someone set with 0.40. The layout
version did not change, so nothing warns about that.

The GUI never sends the user's `via` default as `--via`. acloud treats a default
as a preference and falls back to the room's own exposure where it does not fit,
such as a NodePort default on a room without NodePort SSH; an explicit `--via`
fails instead. The dialog names the default under its blank choice. For the
same reason the create drawer never sends `--nodeport-ssh=false`: acloud adds
NodePort SSH to a new room when the default path is NodePort, and an explicit
false would stop it.

Checked: the command paths and flags the screens emit, against the help of a
CLI built from the v0.40.0 tag. The `playroom list` and `playhouse list` JSON
did not change from 0.39, so the fixtures stand. This is not a live-cluster
check.

### Playhouse edits run `playhouse update`; acloud 0.39 is the minimum — 2026-10-23

_Superseded by [acloud 0.40 is the minimum](#acloud-040-is-the-minimum-the-default-connection-path--2026-11-02): the minimum is now 0.40, and so is the verified version. The reasoning here still holds._

Until acloud 0.38, `playhouse create` with an existing name converged that
playhouse, so the edit drawer re-ran create. 0.38 added `playhouse update` and
made create refuse an existing name, which broke every edit.

The GUI now runs `playhouse update` and needs acloud 0.39 or later
(`backend/local.MinimumAcloudVersion`). There is no fallback to the old create
path for an older acloud: choosing a command by version would put CLI behaviour
in the GUI, and the argument builders would stop being plain serialization.

The minimum is a separate notice from "checked against". That one says a flag
may be missing from the screens; this one says some commands will fail. Like
the other, it is quiet for an unreadable version and never blocks a command.

`VerifiedAgainstAcloudVersion` is also 0.39.0. The command paths, emitted flags
and exposed defaults were checked against the installed 0.39.0 CLI help; the
0.39 JSON fixtures, argument tests and mocked UI checks cover the screen
contract. This is not a live-cluster integration check. A regression test keeps
the minimum supported release from being newer than the verified release.

### A reload serves `index.html` for Angular routes — 2026-10-22

⌘+R on `/rooms` turned the window white: Wails answers only `/` with
`index.html`, and there is no file called `rooms`. `assets.go` now answers a
path without a file extension that the assets do not have with `index.html`, so
a reload stays on the same screen and loads its data again. A missing file such
as `/missing.js` still gets a 404.

Hash routing (`withHashLocation()`) would also have fixed the reload, but it
reads every `#` link as a route, which breaks the `#main-content` skip link.

### Public GitHub checks and automated releases — 2026-09-18

GitHub now runs the standalone app's formatter, linter, frontend build and tests,
Go vet and race tests, generated-binding check, and universal macOS release
rehearsal. This closes the CI gap recorded for the embedded prototype.

The public test suite does not import the private CLI or run its former Cobra
parity tests. Argument serialization and frontend input coverage remain checked;
compatibility with the CLI still needs verification.

Release Please prepares version and changelog PRs. Merging one creates the tag
that triggers Wails packaging, GoReleaser archiving, verification, GitHub uploads
and a Homebrew cask update. Renovate proposes dependency updates without merging
them. The repository uses Apache-2.0, matching acloud-toolkit.

The app is currently ad-hoc signed. The Homebrew cask removes quarantine from
this app only; Developer ID signing and notarization remain a future step.
See [RELEASING.md](RELEASING.md) for setup and the exact release flow.

Tag-based GoReleaser releases replaced Release Please on 2026-11-03. See
[that entry](#releases-are-tagged-by-hand-and-published-by-goreleaser--2026-11-03).

### Windows packaging removed; macOS only in the tree as well as the prose — 2026-09-12

`build/windows/` held everything Wails scaffolds for a Windows release — an
NSIS installer, an MSIX manifest, an icon and an exe manifest — and none of it
led anywhere. The terminal hand-off that `playroom connect` and `auth login`
depend on is implemented for macOS only, so a Windows build would have shipped
an app whose two interactive commands cannot run.

"macOS only, and honest about it" was already the decision. The packaging
assets quietly contradicted it: anyone opening the tree would reasonably
conclude Windows was supported and half-finished rather than not attempted.

Removed, along with its include in `Taskfile.yml`. Only `build/windows/icon.ico`
remains, because the `generate:icons` task in `build/Taskfile.yml` still writes
it; nothing packages it. The platform-guard Go file stays: `backend/terminal/terminal_other.go`
still returns a clear "not supported on this OS yet" naming the command to run
by hand, so nothing prevents the module building elsewhere. Only the claim that
it ships there is gone.

If Windows is wanted later, the hand-off is the work; `wails3` regenerates the
packaging.

### The GUI names the acloud version it was verified against — 2026-09-12

`backend/local.VerifiedAgainstAcloudVersion` records the acloud release whose
flags and defaults these screens were last checked against by hand. When the
running acloud is newer, the sidebar says so under the version number.

The reasoning is the gap above. The standalone GUI drives the installed acloud binary, so it
always runs the exact CLI it will invoke — there is no version skew in the
subprocess. What there _can_ be is skew between the CLI and the screens: bump
the release, rebuild, and a flag added in between has no control anywhere in the
UI. The parity tests exist precisely to catch that, but until they run in CI
they only catch it for whoever ran them. This is the backstop that reaches the
person actually using the app.

It is deliberately **hand-maintained, not derived from the build**. A number the
build sets would only ever say "this binary is this version", which the user can
already see. The value of this one is that a person looked at the screens
against that CLI. Raise it when you have done that, not when the release
changes.

It is deliberately **quiet in every uncertain case**. An older or equal acloud
says nothing, because the GUI was checked against something at least as new. A
version that cannot be parsed says nothing either — a development build reports
no version at all, and warning every developer working on the GUI about their
own build would train everyone to ignore it.

It is deliberately **not an error**. Commands are unaffected: they run the real
acloud, which is the whole architecture. The only thing at risk is a control
being absent, so the notice is amber, sits under the version, and never blocks
anything.

### The Defaults screen affects what the GUI creates — 2026-08-21

Two separate things had to be true for a user's `playroom config` defaults to
reach a GUI-created playroom, and for a while only one of them was.

**Commands run for real.** They used to be _detached_ cobra subcommands, so the
parent hook applying configured defaults never fired. Subprocess invocation
fixed that in the rework.

**Forms open on the configured values.** The create form filled every field from
constants compiled into the frontend, so the GUI sent an explicit value for
everything and the command had no unset flag left to default. The connect dialog
did the same with `user` and `forward-agent`. Both now seed from
`getPlayroomDefaults()` through `PlayroomDefaultsService`, with the constants
kept only as the fallback for a CLI that does not know a key.

`--read-only`, `--privileged` and `--forward-agent` are still sent explicitly —
that is deliberate and unchanged, since the GUI renders each as a definite
toggle. The difference is that the toggle now _starts_ where the user's config
says it should.

### The CLI is the only source of truth — 2026-08-14

The GUI runs real acloud commands rather than reimplementing them. See
[`ARCHITECTURE.md`](ARCHITECTURE.md) for the mechanism.

The alternative — calling the same Go packages the commands call — was what the
GUI did before, and it drifted invisibly: because it executed _detached_ cobra
subcommands, the parent hook that applies `playroom config` defaults never ran,
so the GUI's own Defaults screen had no effect on the playrooms it created.
Nothing in the code said so. Running the real command makes that class of bug
structurally impossible.

### Status may refresh directly; listings may not — 2026-08-21

An amendment to the rule above, because the original wording forbade something
worth allowing. It said anything _a CLI command already covers_ must go through
the CLI — and a playroom's status is covered by `playroom list`, so keeping a
red/green indicator current meant re-running that whole command on a timer.

That is the wrong price for the job. A subprocess spawn, cobra init, platform
API auth, a kubeconfig load and a JSON round trip, every second, to recolour a
dot.

So the line moved, and it is no longer read-versus-write. It is **what exists**
versus **how a known thing is doing right now**. The CLI owns the first
absolutely — which playrooms are there, how they are configured, who owns them.
The second may take a direct path once the CLI has already established the row.

The test, when it is not obvious: _could this call, on its own, make the GUI show
a playroom that is not there, or hide one that is?_ If yes, it is a listing, and
it belongs behind the CLI.

Two conditions keep this from becoming the hole that swallows the rule. A direct
status refresh calls **the same `pkg` function the command calls** — the same
code with the subprocess hop removed, never a second query written for the GUI —
so the two cannot disagree about what a status means. And it **never wins an
argument**: the CLI's answer is the truth, and the next CLI read overwrites
whatever the fast path put on screen.

Mutations are untouched by any of this. Create, delete, start, stop, update,
config writes and scope switches are real commands, always.

See [`ARCHITECTURE.md`](ARCHITECTURE.md) for the same rule next
to the code it governs.

### There is no Retry, because there is no `playroom retry` — 2026-08-21

Failed playrooms used to show a Retry button on the card and the detail screen.
It ran nothing: it set the row to "creating" and raised a toast, and the next
poll put it straight back to failed.

It was not wired up because there is nothing to wire it to. A retry means delete
then create, and the CLI has no single command for that — so building one in the
GUI would be the GUI inventing behaviour the CLI does not have, which is the one
thing this design exists to prevent.

Failed rooms now offer **Edit**, which is a real command (`playroom update`) and
usually the actual fix: the image or the resource requests are wrong. Delete is
the other honest answer.

Round 9 made the way out clearer without adding a Retry: an image pull failure
names the image and the button says **Choose another image**, and **Create similar**
is a visible button on a failed room. Any other failure still shows its reported
status and **Edit**, because only the reported status is known.

If a first-class retry is wanted, it belongs in the CLI as `playroom recreate`,
and the GUI would then call it like anything else.

### Output is captured always, shown on request — 2026-08-14 (revised)

`playhouse create` runs for around twenty minutes. The GUI used to show nothing
at all for the whole of it, and a failure surfaced as a bare `exit status 1`
with the CLI's own explanation discarded. Every command's real stdout and stderr
is now captured, with the exact arguments.

The first version put that output permanently on screen. Tried against a live
playhouse, it was too loud: creating a playroom is a background job, and the
user wanted the plain "Created" toast back, not a wall of CLI output every time.

So the toast and the room's own state are the signal, and the output goes to an
**activity log** that stays closed until asked for — from the sidebar, or by
clicking the toast that started it. The log is one continuous terminal-style
scrollback of everything run this session, held in memory and gone when the app
closes; a scrollback you can read top to bottom beat a structured list of runs
on both familiarity and effort.

**A failure opens the log by itself**, at the command that failed. Quiet is the
right default while things work; the moment they don't, the output is the entire
reason it was captured.

Polled reads are never logged. They run without an operation id, so they emit
nothing — otherwise a list refreshing every ten seconds would bury everything
worth reading.

### Displayed commands are redacted — 2026-08-14

`playhouse create` takes a Tailscale OAuth secret on its command line, and the
GUI shows commands verbatim. So the credential a user had just typed was printed
back to them and copied to their clipboard with the rest of the command.

`cli.Preview` now redacts any flag whose name contains `secret`, `token`,
`password` or `passwd` — matched by substring, so a credential flag added to the
CLI later is hidden by default rather than leaking until someone remembers.
Redaction applies only to what is shown: previews, the log, and error messages.
The executed command keeps the real value.

This is the one place the displayed command deliberately differs from the one
that runs.

### The GUI replaces fzf pickers, not the commands behind them — 2026-08-14

`config use-organisation` and `config use-context` show an fzf picker when run
in a terminal, which looked at first like something the GUI could not do.

It isn't. fzf is only how those commands _obtain an argument_: both take the
value directly (`cobra.RangeArgs(0, 1)`), and the picker is reached only when no
argument was given **and** stdout is a TTY. So the GUI renders the list and
passes the choice — `acloud config use-organisation avisi` — and the picker
never enters into it.

It also degrades safely rather than hanging: in a subprocess stdout is not a
TTY, so a no-argument call returns `invalid organisation` instead of waiting on
an fzf that will never appear.

The same applies to every other fzf-backed command (`kubeconfig get/install`,
`shell`) if they are ever wanted in the GUI. **Render the selection; pass the
result as an argument.**

### Switching organisation writes to the user's config — 2026-08-14

The GUI runs `config use-organisation <slug>`, which updates `~/.acloud.yaml`.
So switching in the GUI switches the user's terminal too.

The alternative was carrying `--organisation` on every command the GUI runs,
leaving the config untouched. That was rejected because it lets the GUI and the
shell drift into different organisations without saying so — and because
"do what the command does" is the rule the rest of this GUI follows.

Switching invalidates almost everything on screen: playhouses, playrooms and the
cached playhouse all belong to the organisation being left. The shell clears
that state and returns to playhouse selection rather than leaving a stale list
up.

### Dangerous flags are exposed, not hidden — 2026-08-14

`--privileged` (all Linux capabilities, host device access) and `--force`
(bypasses the owner guard) are available from the GUI, in Advanced mode and
under "Advanced delete flags", with the CLI's own warning text, and
`--privileged` additionally requires an acknowledgement.

A GUI that quietly omits flags stops being a mirror of the CLI, and users end up
distrusting it. Better to show the flag and the warning.

### macOS only, and honest about it — 2026-08-14

Terminal hand-off is implemented for macOS. Other platforms return a clear
"not supported on this OS yet" error naming the command to run by hand, rather
than failing silently. There is no Windows packaging (see the entry above), and
the hand-off is not implemented for it.

macOS 15 (Sequoia) is the minimum (2026-12-11), set in
`build/darwin/Taskfile.yml` and both `Info.plist` files. The trigger was Go: 1.26
and later only target macOS 13, so the linker warned that its objects were newer
than the 12.0 the build asked for, and a binary built that way could not run on 12
anyway. Rather than follow Go one version at a time, the minimum matches the
macOS versions Apple still ships security updates for (the current release and
the two before it). Go drops an old macOS about once a year, so 15 stays ahead
of it for years. Raise it again when Apple stops updating 15.

### Previews are generated by the backend — 2026-08-14

The preview and the executed command come from one value, so they cannot
disagree. The previous TypeScript builders already had.

### `play` is not in the GUI — 2026-08-22

Play has now been taken out twice, for different reasons, and the second reason
is the one worth remembering.

The first removal, on 2026-07-02, was about behaviour: a drawer-based flow that
reused saved playroom defaults kept surfacing rough edges, such as an invalid
memory-request-above-limit default that only failed at launch.

It came back on 2026-08-14 as a terminal hand-off, which fixed that — the CLI
kept ownership of the session and its defaults, and the GUI only chose where to
open it. The dialog was built and wired end to end. What never landed was a way
in: the button and the `p` shortcut that opened it were dropped, and nothing
replaced them. It then sat unreachable in a shipping build, with the
flag-coverage test reporting all fifteen of its fields as wired — because they
were. Both guard tests were green and neither could see the problem.

So it is out again, this time because dead UI in a release is worse than a
missing feature. `acloud playroom play` is unaffected and remains the way to do
this.

**If it returns, the entry point comes first.** A hand-off is still the right
shape; do not rebuild the old drawer flow.

### The CLI reference is generated — 2026-08-14

`make docs` produces the full flag reference for every command from the cobra
tree. The hand-maintained 41 KB copy that used to live in `gui/` was deleted: it
documented a `gui_function.go` that no longer existed and had signatures that
were simply wrong.

Documentation here describes structure and decisions — things a generator cannot
produce. Flags are never listed by hand.

## Historical — prototype-era entries

These entries describe the prototype, when the GUI lived inside the acloud repository. Each starts with a note on what applies now. Do not read them as current.

### The GUI re-reads the CLI config on every lookup — 2026-09-12

> **Historical in its mechanism, still true in effect.** `contextmanager.Init()` and its package global do not exist in this repository. The GUI now reads `~/.acloud.yaml` itself (`readConfigFile` in `backend/local/session.go`, honouring `ACLOUDCONFIG` and `ACLOUD_CONFIG`) on every lookup, with no cache, so the `auth login` hand-off still notices a new credential. The `os.Exit` in the CLI's config code cannot be reached from here, because that code runs in the `acloud` subprocess.

`backend/local` calls `contextmanager.Init()` before each read, behind a mutex.
It costs a small file read per lookup, and it fixed two bugs that were both
reachable on a first launch.

**The config was loaded once, at startup.** `contextmanager` keeps its state in
a package global and never looks at the file again, while every command the GUI
runs is a subprocess that writes it — organisation switches, context switches,
saved defaults — as is the user's own terminal. The `auth login` hand-off
depends entirely on noticing a change: it opens a terminal, the CLI stores a
credential, and the GUI polls `IsLoggedIn` to find out it worked. Against a
startup snapshot that poll could never return true, so a _successful_ login ran
the full two-minute timeout and then reported "Still not signed in".

**`CurrentContext()` exits the process when no context is set.** It prints to
stderr and calls `os.Exit(1)` — reasonable for a command, fatal for a desktop
app. Someone who has never run acloud has no config file, and `IsLoggedIn` is
among the first things the shell calls at startup, so the window closed
immediately with the explanation going to a stream nobody reads. `IsLoggedIn`
now checks `HasCurrentContext()` first, which is pure.

Both are pinned by tests in `backend/local/session_test.go`, which point the CLI
at a temporary file through `ACLOUDCONFIG` and never run a command.

**What is not fixed:** a _malformed_ config — one naming an api or user that is
not there — still reaches an `os.Exit` deeper inside `GetContext`. Closing that
means the CLI's config code returning errors instead of exiting, which is a
change in the root module. Library code that exits the process is the real
defect; this entry only covers the reachable half of it.

### Concurrency

> **Historical.** This describes the prototype, where the GUI lived in the acloud repository and `pkg/contextmanager` existed in a root module. This repository has neither a root module nor `contextmanager`. `~/.acloud.yaml` is written only by the `acloud` CLI, so atomic writes or locking would be an acloud change, not a change here. The GUI serializes its own scope switches and scheduled stops (see `doc/BACKEND.md`), not writes to the file.

Subprocess execution makes parallel operations safe as far as process state
goes, but two concurrent writes still race on `~/.acloud.yaml`. Mutations are
not currently serialized.

**Where the fix has to live, checked 2026-09-12.** Not here. Because every
mutation is a subprocess, the racing parties are _processes_, not goroutines —
so a mutex in `App` would only stop the GUI racing itself, and would do nothing
about the user running `acloud config use-organisation` in their terminal at the
same moment. Worth having as a cheap mitigation, but it is not the fix.

The fix is in `pkg/contextmanager` in the root module. `ConfigWriter` opens the
file `O_WRONLY|O_CREATE|O_TRUNC` and writes in place, with no lock and no
temp-file-and-rename. So the failure mode is worse than a lost update: the file
is truncated to zero first, and a second process reading in that window sees an
empty config. A crash or an interleave between the truncate and the write leaves
the user with no contexts and no credentials.

Two independent changes, both root-module:

- **Write atomically** — marshal to a temp file in the same directory, then
  `os.Rename` over the original. Removes the truncation window entirely and is
  the larger win for the smaller change.
- **Take an advisory lock** for the read-modify-write, so two processes cannot
  both compute a new config from the same starting point.

Neither belongs in `gui/`, and the GUI is not the only thing exposed to it —
this is reachable from the CLI alone by scripting two commands in parallel.

### Root flags

> **Historical.** This describes the prototype, where the GUI lived in the acloud repository. Nothing here passes `--debug` or `--request-timeout` (checked in `backend/`); `--context` and `--organisation` are likewise never passed. Today the GUI runs commands through `backend/cli/runner.go` with only the arguments each command needs, and switches context and organisation by running the CLI's own config commands.

`--debug` and `--request-timeout` became reachable when commands moved to
subprocess execution, and nothing uses them yet.

`--context` and `--organisation` are settled: the GUI switches the stored
config instead of passing them per command — see below.

### Commands run as a subprocess of ourselves — 2026-08-14

> **Historical.** The GUI no longer ships inside the acloud binary, and `os.Executable()` is not used to find the CLI (it only appears in `single_instance.go`, for the app itself). Today `backend/cli/binary.go` resolves a separate `acloud` binary: `ACLOUD_BINARY`, then a path saved in the app, then PATH and known install directories. Version skew is handled by the minimum-version checks described in the entries on acloud 0.40 and on the verified version.

`os.Executable()`, not a PATH lookup for `acloud`. The GUI ships inside the
acloud binary, so the running executable is exactly the right CLI — same build,
no version skew, and it works for a user who only ever launches the app from
Finder.

### GUI module and launch command — 2026-09-11

> **Historical.** This repository is a single Go module with no `gui/` directory, no `acloud playhouse interface` command and no `make gui-dev`. The app is started on its own (`make dev`, or the built `.app`) and runs a separate `acloud` binary as a subprocess.

The desktop application now launches with `acloud playhouse interface`.
The old `playroom interface` command is removed. A CLI-only build reports how
to obtain the GUI; `make gui-dev` starts development from the repository.

`gui/` owns a separate Go module, the launcher, and its build recipes. Its main
package compiles the CLI together with Wails for both development and release,
so subprocesses still execute exactly the same CLI build. The root CLI module
never imports the GUI. This replaces the earlier root `cmd` registration under
a build tag and makes removing `gui/` independent of CLI builds and module
maintenance. GUI builds no longer run `go mod tidy` implicitly.
