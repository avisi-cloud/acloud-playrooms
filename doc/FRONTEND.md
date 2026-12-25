# The frontend

The Angular application in `frontend/`. Angular 22 · TypeScript 6 ·
PrimeNG 21 with an Avisi Aura preset · PrimeIcons · Wails v3 bindings · Vitest ·
ESLint with angular-eslint · Prettier.

For what the product is, see [`../README.md`](../README.md). For how
commands reach the CLI, see [`ARCHITECTURE.md`](ARCHITECTURE.md).

```sh
npm run dev     # ng serve on 127.0.0.1:4200
npm run build
npm test
npm run check   # the same formatting, lint, build and tests as GitHub
```

The browser dev server is useful for layout work, but anything that calls the
backend needs the real app (`make dev` from the repository root).

## Structure

```
src/app/
  app.ts / app.html / app.css   shell: sidebar, playhouse selector, account menu
  app.routes.ts                 route map, lazy-loaded screens
  core/
    services/                   app-wide state, backend calls, catalogs, console, toasts, page loading
      scope.ts                  context, organisation, playhouse list, and switching between them
      acloud-session.ts         acloud version, compatibility, tool statuses, signing in and out
      window-chrome.ts          native window background and the space its controls need
    guards/                     playhouse-guard
  features/
    playhouse/                  playhouse selection + create drawer
    playroom/                   room list, room detail, create drawer
    defaults/                   the settings screen
    setup/                      the setup a new install walks through
  shared/
    components/                 reusable UI and shared playroom action surfaces
    directives/                 behaviour attached to PrimeNG controls
    models/ data/ utils/        types, constants, helpers
    styles/                     tokens, and the styles shared across screens
  styles.css                    global entry point and PrimeNG overrides
```

## Routes

`/` redirects to `/setup` until setup has been completed once, and to `/rooms`
after that.

| Route                     | Screen                                  |
| ------------------------- | --------------------------------------- |
| `/setup`                  | setup                                   |
| `/playhouse`              | playhouse selection                     |
| `/playhouse/:identity`    | playhouse cluster and node pool details |
| `/rooms`                  | playroom list (guarded)                 |
| `/rooms/:name`            | playroom detail (guarded)               |
| `/settings/general`       | Appearance, Room cards and Menu bar     |
| `/settings/notifications` | Notifications, Warn before idle stops   |
| `/settings/playrooms`     | Playroom templates and Defaults         |
| `/settings/tools`         | Tool paths and Environment variables    |
| `/settings/tools/health`  | Health check                            |
| `/settings/acloud`        | Ephemeral shell                         |
| `/settings/about`         | Updates and Settings file               |

`/settings` opens General, `/defaults` opens Playrooms settings, and
`/settings/health` opens Health check under Tools & environment. The Settings
navigation and command palette both open the category routes directly.

`core/guards/playhouse-guard.ts` sends the user to `/playhouse` when no
playhouse is selected and the backend has no cached one.

### Deep links

The desktop bundle registers `acloud-playrooms://`. Links use the current context
and organisation; the app checks a fresh playhouse list and refuses unavailable
playhouses or a selection changed during validation. It never switches context
or organisation. A validated link may select a playhouse inside that scope.

- `acloud-playrooms://playhouse/<identity>` opens playhouse details in the current scope.
- `acloud-playrooms://rooms/<playhouse>/<room>` opens room details.
- `acloud-playrooms://connect/<playhouse>/<room>` opens the Connect dialog.
- `acloud-playrooms://create?playhouse=<playhouse>` opens the create drawer.

Settings paths also open directly through the desktop scheme, without requiring
a playhouse. For example, `acloud-playrooms://settings/tools` opens Tools &
environment. The Settings, Defaults and Health check aliases use the same
redirects as their browser routes.

Names are percent encoded. Unknown paths, extra parameters and malformed names
are refused. Links only open screens: Connect and Create still require the user
to submit the existing dialog or drawer. **Copy link** in the room details ⋯
menu copies the room URL. Links intentionally carry no credentials, context or
organisation.

`DeepLinksService` starts after shell initialization. Native URL events wait for
its listener before delivery, including on a cold launch. The router's one-use
`connect` and `create` parameters open the existing surfaces and are then cleared.
Dummy mode accepts a `dummy:deep-link` window CustomEvent with the URL as its
string detail, for browser tests without registering an operating system scheme.

The Playhouses screen and chooser both link to playhouse details. Opening details
preserves the current playhouse selection.

The Playhouses screen is one table and the hint under it ("Don’t see your playhouse?"
with Switch organisation and Switch context). The header has the title, "Updated …",
a Refresh icon and **Create playhouse**. The columns are **Playhouse**, **Playrooms**,
**Status**, **Kubernetes** and the actions, which come last and have words: **Open
playrooms** on the playhouse in use, **Use** on the others, **Edit**, and ⋯ with View
details and Delete. Delete protection greys Delete out and the menu says why. Under the
name, one line says where it runs ("In use now · environment · cloud account · region");
long names wrap. The Playrooms cell holds the room count and, for the playhouse in use
once its rooms are read, what they request. An outdated layout gets its own line under
the row with its reason and **Bring up to date**, which opens the edit drawer; a layout
from a newer acloud gets the same line without the button. While a playhouse is being
created, updated or deleted its row shows the state instead of the actions, and an
unfinished create offers **setup incomplete · resume**.

The detail page has the same actions in its header: **Use this playhouse** and **Edit**
next to Refresh, and the same layout line (with **Bring up to date**) above the cards.
The sub-line under the name says the environment and how many playrooms it holds, and
leaves the count out when it could not be read. The facts are in four cards, **Version**
(Kubernetes, Next, update channel, auto-upgrade, layout), **Where it runs**,
**Capacity** (type, configured size, multi-AZ, high availability, NAT gateway) and
**Security**, with **Node pools** below. While the playhouse is being updated or deleted
the actions give way to "Updating…", and the page reads the playhouse again when the
update finishes.

## Talking to the backend

Everything goes through `core/services/wails-api.ts`, the one file that touches
the generated bindings. Nothing else in the app imports `bindings/`.

**Input types are not declared by hand.** They are the generated model classes,
which come from the Go structs, so a field added on the Go side appears here and
a field removed there breaks the build. Their constructors take a `Partial` and
fill in zero values, matching the backend contract: a field the GUI does not set
is left off the command line, so the CLI's own default applies.

Regenerate after changing any exported Go method or input struct:

```sh
make build
```

Never edit `bindings/` by hand.

### The activity log

Anything a user starts runs through `CliConsoleService`, which records the
command and its real output:

```ts
let runId = '';
await this.console.run(`Creating "${name}"`, (opId) => {
  runId = opId;
  this.notify.toast(`Creating "${name}" ...`, 'busy', opId);
  return wailsApi.createPlayroom(opId, input);
});
this.notify.toast(`Created "${name}"`, 'ok', runId);
```

The log stays **closed** by default. The toast and the room's own state are what
a user sees; the log opens from the Activity button in the sidebar footer, from
clicking a toast, or by itself when a command fails. Each command has its own
entry with a start time, reported duration, exit code
and status (OK, Failed or Running). Cancelled commands and terminal handoffs
are labeled separately; missing timing or exit codes say **Not reported**.
Entries remain in memory for the session, bounded to the latest 5,000 lines.

Output folds per entry. More than 20 lines or 2,000 characters starts folded;
Show output reveals it. **All / Failures only** and **Search output** combine to
filter entries. Opening a command from a notification or room resets filters so
that command is visible. Copy command and Copy output copy that entry's retained
text. Copy whole log and **Export log…** include all retained entries, regardless
of filters or folding, with their timing and status. Export uses a native save
dialog (cancellation saves nothing); dummy mode downloads `activity-log.txt`.
Both use only the already redacted text, never a second source of CLI output.

Pass the operation id to `toast()` and the toast becomes a link into the log at
that command. The banner itself is the link, with Enter and Space support;
recognised failures also offer a separate fix button beside the Activity link. Dismissal only closes the toast.

Polled reads deliberately skip all of this — they run without an operation id,
so they emit nothing. A room list refreshing itself every minute, or every ten
seconds while a room changes, would bury everything worth reading.

### When a command fails

A failure is shown in the three parts acloud's own messages are written in:
**what the user was doing**, **why it failed**, and **what to do about it**.

```ts
this.notify.failure(`Could not start "${room.name}"`, error, runId);
```

The caller supplies the first part, because only the caller knows it. The other
two come from `explainFailure()` in `shared/utils/cli-error.ts`, which unwraps
whatever was thrown — a JSON-shaped binding rejection, an HTML error page, a
plain string — and splits the CLI's message at the `; ` its messages use to
introduce a remedy, or at the lines a failure printed after itself. A message
written any other way simply has no remedy and reads exactly as it did before;
nothing is rewritten or invented.

```
Could not start "ai-buddy"
Playroom "ai-buddy" is owned by jasper@avisi.nl, not you (sem@avisi.nl)
Pass --force to act on it anyway
```

All notifications disappear after five seconds, including failures and hovered
notifications. A small countdown bar shows the remaining time. The sidebar's
Notifications button opens this session's history, newest first, with full
messages, remedies, timestamps and links to Activity for command notifications.
History stays in memory and resets when the app restarts.
Recognised failures offer **Sign in to the playhouse again** (repeat the original
command with `--force-install`), **Update playroom**, or **Go to Safety** for an
image requiring privileged mode. The action also stays in notification history;
list read failures expose it inline. Matchers in `shared/utils/cli-error.ts` read
the full CLI message, never a truncated toast. Unknown messages keep their current
presentation. Fixes preserve command inputs and refuse after the selection or
scope changes. Disposable rooms are never offered an in-place update.

For NodePort, Connect offers **Add my current IP to the allowlist** only for the
active playhouse and a selected NodePort path (including the configured default).
It shows the backend preview, then requires confirmation before running
`playhouse update <name> --allow-current-ip`. Success offers **Connect again**.
The app cannot inspect SSH errors in an external terminal or infer a room's
unreported exposure; select NodePort explicitly when its path is otherwise unknown.

When the room reports forwarded ports, the Connect tab has a **Bring ports to this
Mac** group: one switch per reported port, labelled `localhost:<port> to <target>
inside`, all off by default, with "Works while this connection stays open." There
is no free-text entry. A switched-on port adds `-- -L <port>:localhost:<target>` to
the command preview and the hand-off. When something on this Mac already listens
on a switched-on port (`BusyLocalPorts`, checked when the dialog opens and on each
switch), the row says so; Connect stays possible. A room without reported ports
has no group, and the Open tab never has one. `PortForwardSessionService` keeps the
switches per room for the session only; nothing is written to disk. Port chips in
the room details stay as they were: links only on a reported tailnet host.

Dummy mode supports `?failure=session` on the room list, `?failure=outdated`
then starting a stopped room, and `?failure=privileged` then creating a room.
Each simulates one failure per page load; fixes and allowlist updates stay simulated.
`?presence=failed` makes every environment presence check fail, for the Easy API key line.

`describeError()` is the same reading collapsed to one line, for the inline
error states that have room for one.

### Desktop notifications and Dock badge

Settings → Notifications saves two device preferences: **Desktop notifications**
(on by default) and **Dock badge** (Failed rooms by default, Running rooms, or Off).
Room create, start, stop and delete, plus playhouse setup and update, notify on
success or failure only while the window is unfocused. macOS permission is asked
when the first notification would be sent; denial is not repeatedly prompted.
Native failures are logged without changing command results or in-app history.

Commands that wait notify when they return. Room start and no-wait create/delete
wait for the room list to report Ready, Failed, or deletion. Each submitted task
notifies once; unrelated polled transitions do not notify. A scope or playhouse
change stops watching pending no-wait tasks, and a new task replaces the previous
watch for that room. Notifications already delivered retain their original selection.
Clicking brings the app forward and opens the room only if that selection is
still current. Otherwise, including a previous app session or a playhouse task,
it opens the Playrooms overview without switching scope.

The Dock badge counts reported Failed rooms, or Ready and No host rooms for
Running rooms, in the loaded current playhouse. Zero and Off remove it. Updates
are debounced by 150 ms; selection changes clear the previous badge immediately.
Dummy mode logs notification requests and badge counts instead of using macOS.

### Menu bar

`core/services/menu-bar.ts` pushes the current playhouse's room list to the
native menu bar whenever the list, its loaded state or a room's running task
changes, or when a room's shown age changes (each minute for rooms under an hour,
not on every tick). Go never reads the list itself. Rooms are sorted by name and
carry the room card's status label, the SSH host, the connection label from
`PLAYROOM_CONNECTIONS`, the age from `formatAge` and the forwarded ports with the
link `forwardedPortUrl` allows, so the port-link rule stays in one place. A room
action chosen there
comes back as a `menu-bar:action` event and runs through the room card's paths:
start and stop through `PlayroomLifecycleService`, connect and open through
`PlayroomConnectService`. Connect skips the dialog and uses what it would open
on: the remembered choices (see One-click Connect) or else the configured user and
agent forwarding, and the last terminal. Open uses the last editor. Each room also carries `SSHCommand` (`sshCommand(name)`, the text the
card copies) for the native Copy SSH command row. Create similar shows the window and
navigates to `/rooms/<name>?create-similar=1`; the room details page opens the drawer
once the room is known (`CREATE_SIMILAR_QUERY_PARAM`, read like the connect
parameter) and clears the parameter. A request for a room that is gone, in another
playhouse, in another status (Create similar accepts any) or busy runs nothing; it shows the window with a warning. Connect and open
failures also show the window, with the same fixes as the connect dialog.

`MenuBarService` reads playhouses through `ScopeService.loadPlayhousesForMenu` at
startup and after each `scopeRevision` change, with no extra timer. It sends sorted
slugs and `playhousesLoaded` to distinguish “No playhouses” from “Playhouses not
loaded yet”. A `switch-playhouse` action refuses a running scope switch or an
unknown slug, showing the window with a warning. Otherwise it calls
`selectPlayhouse` and navigates to `/rooms` so the new rooms load even when another
screen was open, without showing the window. Choosing the current playhouse does
nothing. The rooms page closes its overlays when the selection changes. Hidden
WKWebView room loading still needs desktop verification. Dummy mode uses its
existing playhouse fixtures and logs their slugs with the menu payload.

Settings → Menu bar saves **Keep running in the menu bar** and sends it to Go
at startup and on change, together with `keepRunningInMenuBarChoiceMade`.
The first close asks once in a native dialog. A saved `true` is already a choice;
a saved `false` or missing value asks until the user answers or changes the
Settings switch. Other cache updates do not count as a choice. On
`window:close-choice`, `MenuBarService` saves both fields, verifies the saved
values, then acknowledges via `SetKeepRunningInMenuBar` before Go hides or quits.
Cancel keeps the window open without saving an answer.

The settings file still exports only the On/Off value; importing a reviewed
change to this switch counts as a choice. Importing an unchanged value does
nothing, including leaving an unanswered choice unanswered. The choice marker
stays device-local. Dummy mode logs both pushes; dispatch
`window.dispatchEvent(new CustomEvent('dummy:window-close-choice', { detail: true }))`
(or `false`) in its console to preview saving an answer. The native dialog itself
cannot be previewed in the browser.

**Open at login** (off by default) sits under it. macOS owns the value, so
`GeneralSettingsComponent` reads it with `getOpenAtLogin` each time the page
opens and keeps it out of the cache and the settings file. After a change it
reads the value back; on a failure it shows `notify.failure` and the switch
returns to what macOS reports. `getOpenAtLogin` returns a state (`on`, `off`,
`requires-approval`, `not-reported`), never an error: Requires approval adds a
hint to approve it in System Settings → General → Login Items, and Not reported
shows inline with the switch disabled and no toast. Dummy mode keeps the value in memory and logs changes.

Before this, every call site passed `String(error)` — which prefixes a thrown
error with its class name, so the JSON a rejected binding call carries stopped
looking like JSON, and the whole blob
(`{"message":"…","cause":{"Arguments":…`) went on screen as the explanation.

### Command previews

`CommandPreviewComponent` owns the preview lifecycle. A form passes it the
backend preview function and the result of its `toInput()` method; the component
fingerprints that input, ignores stale responses, and disables requests while
its overlay is closed. The same `toInput()` result is submitted, so the preview
and the action cannot describe different commands. The frontend never assembles
command lines. Copy shows **Copied** briefly; flag names have a separate theme
color from values, with quotes and spacing preserved by `splitCommandPreview`.
The dummy preview labels its commands `dummy-preview` and emits simulated
activity for room and playhouse actions without running acloud.

### Reviewing updates

Both update drawers use each control’s existing hint for current → proposed
values or "Unchanged". Blank fields and disabled replacement toggles keep the
current setting. Each drawer's pure `describeChanges(current, form)` feeds the
comparisons and the count, including drafts restored for a playroom. The playhouse
drawer tints edited cards cyan like unsaved Defaults and counts changes above its
submit buttons; the playroom drawer is described under Edit playroom below.
Unreported current values show "Not reported → proposed" only after a setting
is edited; unchanged unknown settings have no comparison. Playhouse list reports
no editable settings, so choosing one counts without assuming its current value.
Credentials only say "Replacement supplied".

Run options and allowlist actions have no comparison. They still count as changes
and appear by name in the summary when used. Playroom spec changes (image, CPU, memory, read-only system, capabilities, namespace), or an
outdated room layout, warn that the playroom may restart and disconnect SSH.
Storage, forwarded ports and connectivity changes alone do not show that warning.
Ephemeral storage cannot be changed here.

### Create and Edit playhouse

Both playhouse drawers follow the same quiet pattern as the playroom drawers
([DESIGN.md](DESIGN.md)). The header is the title (Create adds "in <organisation>",
Edit adds the slug) and there are no step subtitles. Labels are plain: no CLI flag names
(the command preview is where flags show). Explanations sit behind an ⓘ
(`app-info-tip`, "About <label>") beside the label. Format examples are placeholders
("e.g. demo", "e.g. 198.51.100.0/24"); a placeholder that says what an empty field
means ("Chosen for you", "Its own schedule") is the one other kind. What stays printed
is state: an error under its field, and the "Currently X → Y" comparison in Edit. Both
drawers use the footer of Create playroom: Copy command with its arrow, ⋯, and the
primary action; the header's close button cancels.

**Create playhouse** has Easy and Advanced over one `CreatePlayhouseForm`, as Create
playroom does (the mode is not remembered: a playhouse is created rarely). Easy has the
name after a fixed `playhouse-` (`demo` and `playhouse-demo` mean the same, and **create
refuses a name that already exists**), the cloud account, **How playrooms are reached**
(Tailscale, NodePort or Port-forward), the Tailscale OAuth client ID and secret when
they are needed, **Playroom machines, at most**, and **Switch to it when it’s ready**.
Its last line says that region, version and machine types use the defaults, or how many
settings Advanced changed, with **Show them** opening Advanced on Review. Advanced has
the tabs **Connection**, **Placement**, **Capacity** and **Review**, without numbers and
with a dot while a tab holds a value that differs from the default. **Kubernetes
version** is one choice first, **Follow a channel** or **Stay on one version**; the
channel comes from `update-channels get`, the versions from `cluster-versions get`, and
the fields still accept typing while a list loads or after a failed read. Tabs never
block. **Create playhouse** is available on every tab once what it needs is filled in,
and Review lists each problem with a **Fix in <tab>** button. An empty row in a list is
ignored. NodePort without your IP address on the allowlist shows a warning that you
cannot reach the playrooms. The client secret is never kept in the cache and is masked
in the command. The same choices give the same command as the earlier form: the
defaults of Easy are the defaults of the old form.

**Edit playhouse** keeps its cards and its before and after comparison, with the
labels and tips of Create. Its footer has Copy command, ⋯ (**Bring up to date**,
**Clear changes**) and **Apply**; the number of changes is said above the footer. A
playhouse whose layout is outdated gets a **Bring up to date** button in the note at the
top of the drawer.

### Easy and Advanced create

The create-playroom drawer shows one form in two modes. **Easy** is one screen;
**Advanced** is five steps named after what you think about, with every option. Both edit the same
`CreateForm` and send the same `toInput()`, so switching never adds or drops a
flag, and the command preview is one click away in both. The size is read from the
four CPU and memory values rather than stored, so it cannot disagree with what is
sent, and Easy says how many advanced settings differ from your defaults instead
of hiding them. The chosen mode is remembered in the local cache. Option names and
their one-line explanations live in `shared/data/playroom-options.ts`, keyed by
CLI flag, so the create, update and Defaults screens use the same words.

The drawer is quiet. The **header** has the title "Create playroom." with "in
<playhouse>" under it, and the **Easy | Advanced** switch (two buttons with
`aria-pressed`) beside the close button. Explanations are not printed under the
fields: an ⓘ button (`app-info-tip`, `aria-label="About <label>"`) beside the label
shows the text from `PLAYROOM_OPTION_TEXTS` in a dark tooltip on hover and focus,
and the same text is the button's accessible description. Format examples are
placeholders and flag names are not shown. Errors stay inline under their field with
their fix buttons, and hints that are state, not explanation (capacity, Not copied,
the Size summary), stay. Switch lists use `app-switch-row` (label, ⓘ, switch).

The **footer** holds a split button **Copy command** (copies the preview command and
toasts "Command copied") whose arrow (`aria-expanded`) shows or hides the command
panel above the footer, a **⋯** menu (More actions) with **Save as template…** (a small
dialog with the name field) and **Discard draft**, then the **Connect when ready**
switch (see Connect when ready), Back/Next in Advanced, and Create. There is no Cancel:
the header's close button cancels. In Advanced the switch keeps the first row and Back,
Next and Create drop to a row of their own when the footer is full. The command is built while the panel is folded away. A slim
**draft bar** ("Picked up where you left off." with **Start fresh**) shows only when
the drawer opened from a restored draft that holds more than the suggested name; it
hides after Start fresh or Discard draft. Easy ends with one line: "Network, safety
and the rest use your defaults.", or "N advanced settings changed from your
defaults.", with **Show them**, which opens Advanced on Review.

Advanced has five steps, `CreateStepKey` in `create-steps.ts`, as horizontal tabs
under the header (`app-step-tabs`: label and a cyan underline on the active one, no numbers, because
Create works on every tab; the nav is named "Create playroom settings" or "Edit playroom
settings"). Create works on every step; Back shows from step 2 and **Next: <step>** names
where it goes. A cyan dot follows the label of a step whose inputs differ from the
inputs built from your defaults, computed per step like the Easy count from
`INPUT_FIELDS_OF_STEP`.

- **Inside:** the coding tool tiles and the repositories (as in Easy), the name, environment
  variables and copy paths.
- **Size and files:** Size and the resource sliders, then the disposable home folder
  switch (its change puts the dot here).
- **Access:** Exposure as a segmented control, forwarded ports, "Also allow SSH over a
  NodePort", the SSH key and a folded Proxy group.
- **Safety:** Capabilities as a segmented control, a list of switches (read-only
  system files, own Kubernetes namespace), idle stop, and a folded row
  "Extra capabilities and privileged mode" (added capabilities, the privileged switch,
  its warning and the acknowledgement; open while any of it is in use).
- **Review:** the name and image as a title, a "What's inside" list with Edit, and
  "Changed from your defaults" with one row per differing step (Size and files, Access,
  Safety) and an Edit link each, then **When creating** (one select: Don't wait, or up
  to 5, 10, 20 or 30 minutes, with a timeout from your defaults that is not in the list
  kept as a choice; and "Sign in to the playhouse again first"), then "Everything else
  uses your defaults." The blocking error, if any, shows under the lists. Waiting is one
  choice on screen but two inputs for acloud (`NoWait`, `WaitTimeout`), which belong to
  no step, so they never put a dot on a tab.

`goToPrivilegedModeOnSafetyStep()` (the image error and the failed-create return) opens
Safety with the folded row open.

### Edit playroom

The edit drawer (opened by **Edit**; it runs `acloud playroom update`) is Advanced mode for an existing room: the same header, step tabs,
footer and look, with only the settings `acloud update` can change. Its styles are
shared with create in `shared/styles/_step-drawer.css`; `resource-slider` and the wait
timeout steps (`shared/utils/wait-timeout.ts`) are shared too. `update-steps.ts` maps
each `describeChanges` field to a step, and a cyan dot follows a step's label while a
setting in it differs from the room.

- **Tool and size:** the **Coding tool** tiles first (the same `app-coding-tool-tiles`
  as Create; the image the room runs now says "In use now"), then the **Size** tiles
  (`app-size-tiles`; Custom stays chosen while its sliders are used), then the CPU and
  Memory sliders with Guaranteed and Maximum, and a Disk slider that starts at the room's size.
  Storage can only grow; a smaller size shows "Storage can only grow" and blocks
  **Save changes**. An image change is listed in Review with an Edit link to this step.
- **Access:** "Replace the forwarded ports" (with "Remove every forwarded port" and the
  port chips), Move to Tailscale, and "Change SSH over a NodePort".
- **Safety:** the capability profile as a segmented control (Keep current first), then
  switches that make a change explicit: change the read-only setting, replace the added
  capabilities, change the namespace setting (turning it off shows the danger note and
  needs the acknowledgement). **When saving** has the wait timeout stepper and Don't wait.
- **Review:** one row per changed setting with was → now and an Edit link to its step,
  then the restart note, "Closing keeps your changes for this room until you quit or
  switch scope." and the blocking error. **Save changes** becomes **Save and delete
  namespace**, in the danger style, while the namespace is being removed.

Footer: Copy command with the show-command arrow, a ⋯ menu with **Discard draft**, Back,
**Next: <step>** and **Save changes**. The header's subtitle is only the room name. The
header's close button cancels and keeps the draft.

Easy leads with the coding tool. Top to bottom: the template row, **Coding tool**,
**Repositories**, **Size** and **Name**, all with one heading style. Coding tool is
`app-coding-tool-tiles`: up to three catalog images (your default first, with "Your
default" and, in the warning colour, "Needs privileged"), then **Other image…**, which
opens the whole catalog and the registry field (id `create-image`, named "Image"). Under
the tiles come the API key line, the image error ("needs privileged mode") and its
**Go to Safety** button. The same tool section is on Advanced Inside, above the
repositories (`app-git-repository-editor`). The tiles are built on `app-choice-tiles`, one
radio group (arrow keys, Home and End move and choose).

**Size** is `app-size-tiles`: Your default, Small, Medium, Max and Custom, each tile
showing its values (`sizeTileLines`, from `describeSizeInPlainWords`; Max says "Whole
machine"). A ⓘ next to the heading holds the line about the machine. Small and Medium are
parts of the playroom machine; Max sets no CPU or memory cap, so it can use the
whole machine, and reserves 1 CPU and 4 GiB. The presets set
CPU and memory together; disk keeps its current value. Custom in Easy opens
CPU maximum, memory maximum and disk sliders with one-stop steppers. When a
maximum falls below your default guaranteed value, the guaranteed value follows
it down to a supported stop and the panel shows the adjustment. Raising the
maximum restores the default guaranteed value when it fits again.

Advanced **Size and files** has a two-handle slider for each of CPU and memory and a
single slider for disk. Each handle uses its own Defaults stops from
`shared/data/playroom-resource-settings.ts`. Both handles offer **None** as their
first stop. Existing values outside the lists are shown with their current
quantity and a thumb at the closest stop (the first stop for unreadable values).
Editing that handle picks a supported value. Opening the form leaves imported
values intact.

The **API key line** reads the key the image needs from `apiKeyOfImage` in
`shared/data/images.ts` (an exact alias match; any other image has no line, see
[the decision](DECISIONS.md#the-gui-knows-which-api-key-an-image-needs)). It has
five states, from `form.env`:

- no entry: "is not passed", with **Pass it from your Mac**, which adds the bare
  key and fills a blank row first;
- `KEY=VALUE`: "set in this form";
- bare `KEY`, checked with `getEnvironmentPresence` (and the login shell setting):
  set shows "passed from your Mac" with an ok check, not set shows a warning
  "isn't set on your Mac", and a failed or not yet finished check shows "passed
  from your Mac" with no check. Unknown never shows the check, and a reply for an
  earlier form is ignored.

In the dummy preview the bare key is set only while Settings reads the login shell;
`?presence=failed` makes the check fail.

The name is suggested, so nobody types one first. `PlayroomNameSource` (`typed`,
`first-repository` or `random`) says where it came from. When the drawer opens with
an empty name it takes the clone folder of the first repository that would clone,
cleaned and cut to 50 characters, and otherwise an `adjective-noun` pair from two
fixed word lists. A suggestion follows `form.git` until the user types in the field;
a taken name (from the loaded rooms of this playhouse) gets `-2`, `-3` and so on.
The shuffle button (**Pick a random name**) sets a random name, and a small tag in
the field says "from first repo" or "random" and is hidden once typed. Drafts store
the source; a draft from before it counts as typed. The helpers are in
`shared/utils/playroom-name.ts`.

The Inside step reports Set / Not set under each bare environment key and
warns that inline `KEY=VALUE` entries enter the command line. Settings can opt into
reading the login shell; only that boolean is cached. Create asks before omitting
a missing key, including in Easy mode with a restored draft. A failed presence
check blocks submission. Resolved values never enter the frontend.

The name field checks the loaded rooms in the selected playhouse while typing and
shows **Already used in this playhouse**. Invalid names offer a **Use …** button
that lowercases, replaces spaces and underscores with dashes, drops invalid
characters and trims edge dashes. The CLI still validates the submitted name.

**Create similar** in a card's menu or the room details menu starts Advanced on
Inside with a suggested random name (the copy has none), replacing the restored draft. Reported image, CPU,
memory, storage size, ports, known capability profile, additions and ephemeral
storage override the configured defaults. Everything else keeps its defaults,
with a **Not copied** hint naming those settings. Privileged mode starts off and
still requires acknowledgement. Closing saves this form as the new create draft.

### Playroom templates

The create drawer saves named options as local templates and applies them to the
same `CreateForm` used by Create similar. In both modes a **Start from** row of pills
(30px) sits above the form: **Last used** (with a clock icon) first, then one pill per
saved template. The applied pill is highlighted until the form changes. **Last used**
is the last submitted create form without name, playhouse, SSH key and inline
environment values (the same fields a template leaves out). It is kept in the cache as
`lastUsedCreate` when Create is accepted, and no pill shows until one exists.

Picking a pill replaces the form at once, keeping a copy of the form as it was, and
shows a dark bar just above the footer, inside the drawer: "Applied “<name>”. Your
previous repositories and size were replaced." with **Undo**. Undo puts the copy back
exactly, including the name and where the name came from. The bar hides after eight
seconds; it is not a toast and is not kept in the notification history. Only the
latest pill can be undone, and the copy is dropped when the drawer closes.
Save as template… is in the footer's ⋯ menu and opens a small
dialog with the name field.
Applying keeps the current room name, playhouse and SSH key, replaces every saved
option, and resets privileged acknowledgement. Creation
still uses the normal validation, environment presence check, preview and CLI path.
Acloud refuses unsupported playhouse options with its normal failure message;
node-pool availability is not reported by the playhouse list, so the GUI does not
guess compatibility or silently remove an option.

Settings → Playroom templates sits after Environment variables and before Tool paths.
Names appear as text until Rename opens an input; Enter saves and Escape cancels.
Delete, export and import remain available alongside the names. Only
bare environment keys are saved (inline values are stripped when saving); SSH
keys and privileged acknowledgement are excluded. Import refuses unknown fields,
unsupported versions, incomplete options, invalid choices and duplicate names.
An import with a conflicting name changes nothing; rename the existing template
first. Read or write failures remain visible and do not replace the saved list.
Dummy mode uses in-memory templates, a JSON download and a browser file chooser;
reload resets its templates. The live app uses native Wails file dialogs and Go
storage. `PlayroomTemplatesService` exposes async state through signals.

### Requested resources

The Playhouses table shows requested CPU, memory and storage under the room
count of the playhouse in use (`Requested 4.5 CPU · 18 GiB · 140 GiB`, rounded to
2 decimals), for all rooms of that playhouse including stopped rooms. The
overview no longer shows them. The line appears once the rooms of that
playhouse have been read (open the overview first); before that nothing is shown,
never zero, and the other playhouses show nothing. Hover or focus it for the full
totals, yours, and counts such as **2 rooms without a CPU request**; a warning
icon marks that some are missing. Missing ownership says **Not reported** for
yours. `describeRequestedTotals()` builds the texts for the page, and
`shared/utils/requested-resources.ts` parses Kubernetes decimal, binary and
exponent quantities into cores and bytes, then shows memory and storage in GiB.
Missing, malformed, negative or non-finite quantities stay unknown; explicit
zero remains known. No capacity or percentage is inferred from these requests.

Playroom cards, list rows and details show live CPU, memory and home-folder
usage from the existing playroom list refresh. Usage is shown alongside the
limit or home-folder size when available. Cards add a thin bar meter
(`shared/components/usage-meter`, `role="meter"` with the exact value as its
text) only when both usage and a limit or size above 0 are reported; without a
limit they show the text alone, never an empty bar.
`measurePlayroomUsage()` in `shared/utils/playroom-usage.ts` supplies the text
and the used fraction. At 80% used (`ALMOST_FULL_FRACTION`) a metric turns to the
warning tone, through the meter's `tone` input, and says **Almost full**. Missing or unreadable usage is
omitted in the overview and shown as **Not reported** in details, including
for stopped rooms.

On your own ready room, a card with an Almost full meter also shows **Resize**, which opens
Edit on **Tool and size**. Rooms owned by someone else, and an unknown current user, get no
Resize.

### One-click Connect

**Connect** does not open the dialog. `PlayroomConnectService.connectDirectly(room)`
connects at once, with the same choices the menu bar uses: the remembered choices
or else the configured user, route and agent forwarding, the last terminal
(`readCache().lastTerminal`, else Terminal), and the ports switched on earlier this
session for that room (`rememberedForwards`). The card, the list row, the colleague
row, the room details, the command palette (**Connect**) and the menu bar all call it.
A failure shows the same toast and fixes as the dialog.

### Connect when ready

The Create footer has a **Connect when ready** switch, and the card of your own room
that is being created has the same switch ("Connect when it's ready"). The Create
switch starts off and is remembered on this Mac (`CacheState.connectWhenReady`); the
card switch starts off for every room and is not saved.

`ConnectWhenReadyService` only says which rooms wait, in the app's memory, each with the
playhouse, context and organisation it was asked in. `ConnectWhenReadyWatcher` (started
by the app shell) reads the room list: a waiting room that is **ready** gets one
`connectDirectly` (the one-click Connect above, so the remembered choices and the
"Opened "<name>" in <terminal>" toast) and is forgotten before it connects, so a
terminal never opens twice. A **failed** room is forgotten and opens nothing. These also
forget the room: turning the switch off on the card, deleting the room, a failed create
command, and choosing another playhouse, context or organisation. Closing the app forgets
them all. A room missing from a read is not treated as deleted (the list can lag behind a
create), so a room deleted outside the app waits until the app closes. When the switch is
off nothing else changes: the `Created "<name>"` toast (or the desktop notification for a
no-wait create) still says the room is ready. The switch is on cards only, not on list
rows or the details screen.

Everything else sits one step away. On the card, the details page and the list row's
⋯ menu, an arrow next to **Connect** (accessible name "More ways to connect",
reachable and operable by keyboard) opens **Copy SSH command**, **Copy host** (when
the room has a copyable host) and **Connect with other options…**, which opens the
Connect dialog. The colleague row has no arrow; its ⋯ menu holds the same
**Connect with other options…**. The palette says **Connect with options**.
**Open in editor** still opens the dialog on its Open tab: the editor has no other
place to be chosen. Menu-bar Open uses the last editor.

**Use these choices next time** is a switch on the dialog's Connect tab. When it is on,
executing Connect saves user, route and agent forwarding in `CacheState.connectChoices`
(on this Mac only, like the other cached choices), and the next one-click Connect uses
them. Turning it off and connecting clears them. Ports are never saved: they stay
session-only per room (`PortForwardSessionService`).

**Start and connect.** acloud's `playroom connect` and `playroom open` start a stopped
room first (`ensureStarted`), so a stopped room you own shows **Start and connect**
(card, row and details) and the dialog says "Stopped. Connecting starts it first."
After the hand-off the room is shown as Starting and a toast says "Starting "<name>"
and opening it in <terminal>"; the next list read confirms it. **Start** stays in the ⋯
menu. acloud refuses to start a room owned by someone else without `--force`
(`ensureOwned`), which the GUI never passes, so a colleague's stopped room keeps
**Start** (which acloud refuses too) and has no **Start and connect**.

### Failed rooms

A failed card and the details banner say what acloud reports and nothing more. For
`ImagePullBackOff`, `ErrImagePull` and `InvalidImageName` (`failsToPullImage()` in
`shared/utils/playroom-display.ts`) the sentence is "The image **<image>** can’t be
pulled." with the raw status beside it, and the primary button is **Choose another image**
(**Change image** in the list); both open Edit. Every other failure keeps "Provisioning
failed. Reported status: <status>" and **Edit**; no cause is guessed. **Create similar** is
a visible second button on the card and the details screen, so it leaves their ⋯ menus
while the room is failed (the list row keeps it in its menu). There is still no Retry; see
Decisions.

### Repository picker

In the create drawer's **Git repositories** section, **Add a repository** opens
an inline dropdown. The GitLab and GitHub tabs show which hosts can search and
remember the last source used. If that source becomes unavailable, the first
working source is selected. With neither source available, the field shows the
setup hint and still accepts pasted URLs. If the source checks fail without a
message, the field shows **Repository search is unavailable.**

Before typing, the dropdown shows up to five favourites and five recent
repositories for the selected host. Typing shows matching favourites before
search results after a 250 ms pause. Only the latest query can update the
results. A row marked **Added** is already in the form. Use ↑/↓ to move through
the available rows, Enter to add one, and Tab to reach source tabs and stars.
Escape closes the dropdown and keeps focus in the field. Enter also accepts a
typed URL. Pasting a URL or several lines adds them immediately.

Each repository card shows its source, path and branch, with a remove button.
The card explains invalid URLs and can convert SSH remotes with a known HTTPS
equivalent. A private-repository hint names the token the host accepts. **Token
passed** appears when the matching token is forwarded or **Pass Git tokens** is
enabled for a supported host. The form still stores each entry as `url[@ref]`.

### Bulk playroom actions

The overview keeps selection in page signals, outside the cache. Select playrooms
shows card checkboxes; Command-click (or Control-click) toggles a room and
Shift-click adds the visible range. Select all mine selects owned rooms matching
the current filters. Unknown ownership cannot be selected. Changing playhouse or
scope clears selection and any open bulk delete confirmation.

Start applies to stopped rooms, Stop to Ready or No host rooms, Update outdated
to outdated persistent rooms, and Delete to rooms outside a transition. Delete
lists every submitted name and requires typing `delete` once. `runForEach` runs
commands sequentially because CLI config writes can race (see DECISIONS,
Concurrency). It rechecks ownership, scope, pending commands and eligibility
before each command, continues after failures, and publishes each room's progress
and a final succeeded/failed/skipped summary. Success means the CLI accepted the
command; Start still settles through normal polling. Each command uses the usual
lifecycle activity entry. Bulk runs suppress per-room progress and success toasts;
failures remain in the summary and retain their usual error notification. Dummy
mode uses the same simulated lifecycle methods.

## State

State that must outlive a screen lives in a service, because every screen is
destroyed on navigation.

**`app.ts` holds none of it.** The shell turns service state into menus and
decides what happens on screen when one of them finishes something; that is all.
It used to own the scope pickers, the playhouse list, auth, the version, the
tool statuses and the native window as well, which made it the largest file in
the app and put the same "clear what belonged to the old scope" block in two
places, where they drifted. Those are now `ScopeService`,
`AcloudSessionService` and `WindowChromeService`.

`core/services/scope.ts` owns the top of the sidebar hierarchy: the current
context and organisation, the lists to switch between, the playhouses inside the
current organisation, and the switch itself. A switch returns a result rather
than raising its own toast, so the shell stays the only thing that talks to the
user.

`core/services/acloud-session.ts` owns what the GUI knows about the acloud it is
driving — version, compatibility notice, whether tailscale and ssh are on
the `PATH` — and who is signed in to it. The two halves of an interactive login
are deliberately separate: `openLoginInTerminal()` returns as soon as the
terminal is up, and `waitForCredentialsToAppear()` is the half that knows
whether it actually worked. Treating the first as success is what used to make
the GUI say "Signed in" to someone who had closed the terminal.

`core/services/window-chrome.ts` keeps the native window in step with the app:
the gap macOS traffic lights need, and the background colour behind the page.
Both have to happen in the window rather than in CSS, because the background is
what shows at launch before the first paint and in the gap during a live resize.

Settings shows separate Acloud command, Tailscale command and T3 Code path cards. Each supports
a typed path, a native file picker, checking again, and returning to automatic
lookup. The Tailscale choice is remembered across launches and applies to acloud
subprocesses and terminal connections. Saving or clearing it refreshes the sidebar
tool status. The cards live in `features/settings/components` and use
`shared/styles/_binary-card.css`. Setup reuses the Acloud card. The optional
T3 Code path is used to detect whether to show the T3 Code row in room details.
Users open T3 Code separately to add the SSH environment. Defaults remains
dedicated to playroom defaults.

Settings → **Settings file** exports and imports one JSON file
(`acloud-playrooms-settings.json`). The schema, its validation and the change list
live in `shared/utils/settings-file.ts`; `core/services/settings-file.ts` reads the
current values, and applies a confirmed import through the same service setters,
tool path calls and `PlayroomDefaultsService.saveDefault` (so `playroom config
set/unset`, in Activity) the screens use. Go's `ExportSettings` and
`ReadSettingsToImport` own the native dialogs and refuse files over 1 MB. Dummy
mode downloads the file and reads it from a browser file picker. See DECISIONS for
what is included and why an import replaces.

The health check (`features/settings/pages/health-check`, at `/settings/health`) runs
`CheckHealth` once on open and again with **Run again**. It is opened from the Settings
header and from the **Run health check** action on a connect or open failure that no
specific fix recognises (`CommandFixService.healthCheckAction`). It sends the terminal
and editor the connect dialog would open with. The Tailscale check is skipped only when
the selected playhouse's listed rooms report hosts and none is a `.ts.net` host; see
DECISIONS. Each result shows its status, explanation, fix, a copyable command and, for
acloud, Tailscale paths and sign-in, a button that opens Settings or signs in. **Copy
results** puts a plain-text summary with the app version on the clipboard.

`core/services/playroom-state.ts` holds the selected playhouse, user, theme and
room list as signals. Two fields there exist because of specific bugs:

- `scopeRevision` ticks on every context or organisation switch. Screens watch
  it and reload, since a switch invalidates everything below it whether or not
  it navigates anywhere.
- `roomsLoadedFor` records which playhouse the current room list belongs to.
  Without it, returning to `/rooms` replaced a populated grid with loading
  skeletons even though the data had not moved.

`core/services/playhouse-jobs.ts` owns playhouse creates and deletes. They run
for many minutes and must outlive the screen that started them: when that state
lived on the component, navigating away and back lost the progress banner and
the polling while the command was still running.

`core/services/playroom-defaults.ts` caches the user's `playroom config`
defaults so the create drawer and connect dialog open on the values the Defaults
screen shows, rather than on constants compiled into the frontend.

`core/services/playroom-lifecycle.ts` owns room creation and updates as background
operations. Both drawers close as soon as a validated submission is accepted;
their X, Escape and dismissal remain available whenever open. Pending operations
prevent duplicate commands for the same room. Submitted input is copied, and
successful completion only clears that draft revision in the original selection.
Failures keep the draft in memory. Completion refreshes the applicable room list
without navigating, and a failed refresh is reported separately from the command.

`core/services/image-catalog.ts` similarly owns the immutable image-flavor
catalog. Create, update and Defaults share one successful request per session;
a failed request is not cached, so opening a surface again can retry.

The Defaults page describes each supported key once in a typed registry: its
group, control kind and options live together. Unknown keys returned by a newer
CLI remain editable under an Other group instead of disappearing from the UI.

The room list and room detail page both delegate connect, update and delete
overlays to `PlayroomActionsHostComponent`. It owns the selected room, delete
options and preview, and emits after a successful deletion. This keeps the same
irreversible action identical from both entry points. Repeating string flag
controls (`--env`, `--git`, `--copy`, `--port`) use one shared list editor that
also guarantees the form retains an editable blank row. Pasting several lines
into a row fills one row per line. `--git` wraps it in `GitRepositoryEditorComponent`,
which explains entries acloud would not clone, hints at a missing clone token from
the form's environment variables, and suggests recent repositories
(`shared/utils/git-repository.ts`; see DECISIONS).

`core/services/setup.ts` reads each setup step's status from the services above
and keeps `setupCompleted`. Setup opens at launch only: a fresh install through
the `/` redirect, and a completed one whose acloud or login broke through the
shell, once `ngOnInit` has read the installation. A cache from before setup
existed (no `setupCompleted` key) with a playhouse counts as completed, so
upgrades skip it.

`shared/utils/cache.ts` persists the last playhouse, playroom, editor, terminal,
theme, background grain, AME Robot, create-playroom mode, playroom view, owner grouping, pinned rooms, the last ten git repositories of
successful creates (URLs without ref or credentials) and `setupCompleted` to localStorage
under `acloud-playroom-gui-cache`. Background grain defaults to on; Settings →
Appearance applies changes immediately to the outer background and content panel.
The theme setting offers horizontal radio tiles for Light, Dark and System. System follows live changes to
the computer’s appearance, including the native window background. Theme controls
live in Settings. AME Robot defaults to on and can be hidden from Appearance.
Activity and Notifications share one row in the sidebar footer.

**Narrow windows.** Below 1100px (`COMPACT_SHELL_MAX_WIDTH` in
`core/services/shell-layout.ts`, kept in step with the media query at the end of
`app-sidebar.css`) the sidebar is a 64px strip of icons, by width alone. Three
helper classes in `app.html` say what each element does in the strip:
`strip-hide` (drawn as one pixel but still read out, so the icon keeps its
accessible name), `strip-gone` (removed) and `strip-only` (exists only in the
strip: the compatibility warning and `<app-update-notices placement="strip">`,
an icon with a dot). `ShellLayoutService.compact` is the same breakpoint as a
signal, for what CSS cannot do: tooltips are on only while collapsed, and the
Playrooms header shows the playhouse name as a button opening the chooser. See
[`DECISIONS.md`](DECISIONS.md#the-sidebar-becomes-an-icon-strip-below-1100px--2026-12-25).

## Scope: context and organisation

The sidebar reads top-down as a hierarchy — context → organisation → playhouse →
playrooms — and the top two are switched with `config use-context` and
`config use-organisation`.

The CLI offers those lists through fzf, but that is only how it obtains an
argument: both commands take the value directly. The GUI renders the list and
passes the choice. See [`DECISIONS.md`](DECISIONS.md).

Both go through `ScopeService`, which runs the command, clears everything that
belonged to the scope being left, and re-reads context _and_ organisation (a
context carries its own organisation, so switching one moves the other). `app.ts`
does the part the user sees: the toast, and the return to playhouse selection.

The clearing is one method — `forgetEverythingBelongingToPreviousScope()` — and
signing out calls the same one. It used to be a copy in each, which is how the
two came to clear slightly different things.

The sidebar shows all three in one **Working in** block, set apart from the
screen navigation: context and organisation on a row each, the playhouse on its
own line below. Names stay on one line and are cut short, with the full name on
hover, so a long playhouse name cannot push the block into the links below it. A
value acloud did not report reads "Not reported". The block opens the playhouse
chooser (`features/playhouse/components/playhouse-chooser`), where each level has
one line explaining it and changing context or organisation switches at once.
Signed out, the block says so and leads to setup instead; see
[`DECISIONS.md`](DECISIONS.md#working-in-leads-to-setup-only-when-signed-out).

Switching writes to `~/.acloud.yaml`, so it moves the user's terminal too.

The overview uses one active status chip, with counts after Search but before
the status filter. The counts include every room, yours and your colleagues'. Only matching statuses appear, plus an active zero-count
status so the current filter remains visible. Search matches name, owner, image
and both forwarded port numbers. Stars on cards and details pin rooms per
playhouse; pins come first within every sort and persist across launches. A
successful list load drops pins for rooms no longer reported, while failed or
pending reads leave them intact. Old caches start with no pins. Stopped cards
use quieter theme surfaces and neutral text and actions without reduced opacity.
Cards show the connection type from `playroomConnectionType()` as an icon badge
before the host; the label and description are in a keyboard-reachable tooltip.
Icons live with the labels in `PLAYROOM_CONNECTIONS`. An unknown type keeps the
text **Not reported**. `describeSshHost()` shares the host display rules: tunnel
rooms show only **Port-forward tunnel**, and blank hosts have no copy action.
Cards keep the badge before the host, with a full-host tooltip and a copy button
that shows **Copied** without opening the card. Room details start Connection
with **SSH host**, combining the path label and reported address on one line,
with the description below. Missing hosts keep **not yet assigned** there.
Both copy actions preserve the host exactly as reported by acloud.

The overview has one line of controls: the title, search (`/` shown inside the
field), **View** and **Create playroom** (`C` shown inside the button). The
shortcut legend is gone; the shortcuts dialog stays. **View** is a popover with
the sort (Name, Newest first, Status), the layout (Grid, List) and **Select
playrooms**. The second line holds the status chips on the left and **Updated …**
with a refresh icon on the right. At 1280×800 the first card starts at most 180px
from the top. There is no breadcrumb on this screen, because the sidebar shows
the playhouse.

When acloud reports who you are, the rooms are split in two. **Yours** shows
your rooms as cards (or the table in List), pinned first and then the chosen
sort. **Colleagues** is a compact list below it, with the owner and image, the
status, **Connect** (or **Start** for a stopped room, because acloud refuses to start
someone else's room) and a ⋯ menu that holds Connect with other options…,
Open details, Open in editor, Stop, Edit, Keep running, Create similar and
Delete. Its heading folds the list; the choice is saved in `CacheState` as
`colleaguesCollapsed`, like the layout (`playroomView`). A room whose owner acloud
did not report is listed under Colleagues, with owner **Not reported**. When
acloud does not report who you are nothing says anything about ownership: one
list, as the cards or the table, with no headings. `splitPlayroomsByOwnership()`
is the pure helper; it keeps the order it is given, so pins and the chosen sort
carry into both lists. Search and the status chips filter both lists. Select
playrooms, **Select all mine** and Shift ranges only ever cover your own rooms
(`canSelect`); Colleagues' rows have no checkbox. Old caches with `groupByOwner`
ignore it and open the Colleagues list unfolded.

Both views use the same filters, sorting, pins, selection and
`PlayroomActionsHostComponent` overlays. The table's `PlayroomRowComponent` and
the Colleagues row (`PlayroomColleagueRowComponent`) inherit the card's
presentational inputs, outputs and action behavior; the table's Size
column shows CPU and memory request / limit plus disk allocation. Missing row
metadata says **Not reported**; reported empty ports say **None**. Owners use
the same **you** / owner label as cards, with full owner names in title tooltips.
Names wrap to a second line before they are cut, and the full name is in the
tooltip. Cards and rows show the short image
name from `shortImageName` (last path segment plus tag, for example
`opencode:latest`); the full reference stays in the tooltip, and search, Create
similar, copy details and room details keep the full value. In the table the
image and the age sit under the name, with **Disposable** after them for a room
whose disk is discarded (columns: Name, Status, Size, Actions; Owner only while
acloud has not reported who you are; ports are in room details), followed by three small usage meters (CPU, Mem, Disk): the exact
numbers are in one tooltip on the group, and a meter at 80% or more is amber and
shows its percent. A metric without a known limit has no bar and shows its
value. The table fits its container with compact icon actions always at the
right; below 900px of table space, Size is hidden and remains available in room
details.

**Find mine in all playhouses.** A link beside **Yours** (and under "No playrooms
yet" in an empty playhouse) lists your rooms in the other playhouses of this
organisation. Nothing runs until it is clicked. `MyRoomsElsewhereService`
(`core/services/my-rooms-elsewhere.ts`) lists the playhouses, then runs
`playroom list --mine` once per playhouse, one after the other, because acloud has
no call for all of them. It reads the first 25 and says how many it skipped, and
reads a slug once even when two environments share it. Results fill in per
playhouse as they arrive, with status and age. A playhouse that cannot be read
shows acloud's message and does not hide the others. Opening a room does what a
link from outside does: `TerminalPlayhouseService.choose()` switches playhouse,
then the room's details open. The results are forgotten when the context or
organisation changes (`scopeRevision`) or on Hide, not when you only switch
playhouse. The link is only there once acloud has said who you are, because
`--mine` needs that. See
[`DECISIONS.md`](DECISIONS.md#find-mine-in-all-playhouses-reads-one-playhouse-at-a-time--2026-12-25).

`sortPlayrooms` is a pure helper. Sorting by age puts rooms with an unknown age
(`ageMin` is `null`, shown as Not reported) last. Grid/List changes preserve
selection.

## Playroom status

The room detail header has a back arrow, the name with the status chip next to
it, and one line with the image, the owner (`yours` for you) and the age. It has
no breadcrumb, because the sidebar shows the playhouse. Names truncate within
the header, with full names in tooltips available on hover and keyboard focus.

`mapStatus()` in `shared/utils/playroom-mappers.ts` folds backend status strings
into the GUI's status keys, and `shared/data/status.ts` holds their labels,
tones, icons and descriptions. When the backend gains a status, update both together —
cards, tags, polling and copy all read from them. Cards show the status as one
chip with icon and label, and list rows put the same icon before the label. Only
the spinner of a busy status turns. The raw CLI status is in the tooltip
(`statusTooltip()`), not printed next to the label.

An unrecognised status maps to `unknown` rather than to a guess. It keeps
polling, because the alternative — calling it `creating` — told users a room was
being provisioned when nobody knew that.

Playhouse versions label the layout and Kubernetes version separately, in both
the table and its folded narrow-window content. Layout status says Up to date,
Update available, Needs newer acloud or Unknown, with an update action only where
supported. Room cards show update availability, and room details show configuration
status. Outdated disposable rooms say Recreate to update; no numeric room version
is inferred from the CLI's `Outdated` flag.

Room details put getting in first. The actions row has **Connect** with its
arrow, **Open in editor**, **Edit** and **Stop**, and on the right **Keep running…**
(`app-room-keep-running`) with an ⓘ for what the hold does; it says **Kept
running until …** while a hold is active, and is only there for a running room.
Under it are three usage tiles (CPU, memory, home folder) with the reservation
and limit. At 1280×800 the actions and all three tiles are in view. A **“none”
means …** note shows only when a reservation or limit is `none`.

Below are two columns. **In your browser** has one button per forwarded port: a
tailnet room opens `http://<host>:<Port>` in the default browser, other rooms
list the port as text, and each has a copy button. **From your own terminal**
has the SSH command (with _Works after the first Connect or Open._), the host
with its connection type, the `acloud playroom connect` command from the backend
builder (agent forwarding off; preview failures are visible and retryable) and,
when Settings → Tools finds T3 Code, the copyable `playroom-<room>` SSH alias
with steps for adding it to T3 Code. Acloud writes the SSH configuration on
Connect or Open; T3 Code uses the path of the most recent connection from the
app. In the dummy preview, append `?t3-code=missing` to see the card without T3
Code. **Latest command** jumps to the room's latest retained command. **About**
has the image, configuration, created, storage, system files, capabilities, the
owner when it is not you, and the disposable-storage warning; **Idle stop** sits
under it. A failed room shows no browser or terminal card and no hold, because
none of them work. A colleague's stopped room offers **Start**, not **Start and
connect**, because acloud refuses to connect a room that someone else owns.

The header has icon-only Pin, Refresh and ⋯ buttons with tooltips; the ⋯ menu
holds Copy link, Copy details, Start (stopped room), Create similar and Delete.
The page keeps the reported creation time, shows CLI failure reasons and explains
disposable home-folder retention. Resource requests and limits appear alongside
the latest reported usage. Latest command jumps to the latest retained
command for that room, playhouse and scope revision in this app session; it is
not a durable history. Switching scope never reassigns an in-flight command's
association.

Room details fold unreported rows behind one **Show N more details** button
below the sections (`unreportedDetailFields()` in
`shared/utils/room-detail-fields.ts`):

1. A row is _unreported_ when acloud gave no value for it.
2. Unreported rows are folded, except rows about reaching or acting on the room:
   the connection type, SSH host, forwarded ports and Configuration. These
   always show, also when unknown.
3. Notices are never folded: the status banner, the disposable home folder
   warning, the ports hint and section notes.
4. A reported value is never folded, including "None", "none" and "None this
   session".
5. Copy details keeps every field.

Age folds together with Created, because it is derived from it. Unknown values
say **Not reported**. When all the usage tiles, or all of storage, system files
and capabilities, are folded, one **Not reported** line stands for them. The button says **Hide details that are not
reported** when open, uses `aria-expanded` and `aria-controls`, and is not
shown when nothing is folded. Open or closed is page state only: it folds again
when another room opens.

The room list refreshes itself in the background. `nextRefreshDelay()` in
`core/services/playroom-lifecycle.ts` decides when, and is the one place to
change it:

- every 10 seconds while a room is in a transitional state or a started room
  has not settled yet, every 60 seconds otherwise;
- slower while the window is hidden or minimised (`document.visibilitychange`):
  every 30 seconds while a room changes, every 5 minutes otherwise, with one
  read straight away when it is shown again. The menu bar and the "ready"
  notifications read this list, so it never stops;
- after failed reads in a row it waits 60 seconds, 2 minutes, then 5 minutes
  until a read succeeds, never faster than the delay above. Only the first
  failed poll in a row raises a notification; a failure the user's own Refresh
  already reported raises none.

The room detail's own 10-second read and the playhouse list's 15-second poll
skip their ticks while the window is hidden (`repeatWhileTheWindowIsVisible`).
The playhouse list reads once when the window is shown again; the room detail
does not, because the room list read above already runs then.

Polling starts with the first read a screen makes for the current playhouse,
so nothing polls before setup or a playhouse choice. Editing rooms locally
(ages, optimistic patches) does not push the next read back. The Playrooms
header says when the list was last read ("Updated 8s ago",
`state.lastRefreshedAt`) next to its Refresh button.

A tick that arrives while the previous read is still running is dropped rather
than queued, so a slow list cannot stack subprocesses behind itself. A read the
_user_ caused is repeated instead of dropped: it may be for a different
playhouse than the one being fetched, and dropping it left the new playhouse
showing nothing at all.

The list screen reads the rooms from an effect on the selected playhouse, not
from `ngOnInit` alone. Choosing a playhouse in the sidebar navigates to `/rooms`
— the route the screen is already on when it is open — so Angular reuses the
component and no second `ngOnInit` fires. Arriving from another screen still
reads exactly once: the effect's first run is that read.

Room details and each card’s menu copy `ssh playroom-<name>`. The alias works
after the first Connect or Open, which writes the SSH configuration. Copy buttons
show Copied; Copy link and Copy details in the room details ⋯ menu confirm with
a toast instead, and stay available while an operation runs. Copy details
exports the reported configuration, app launch version and the same acloud
version as the sidebar as plain text; missing facts say Not reported.

Forwarded ports are buttons in In your browser. A button links to
`http://<host>:<Port>` in the default browser and has a copy button. The CLI listing has no exposure field: only a reported MagicDNS
host ending in `.ts.net` enables a link and identifies Tailscale in copied details.
Other ports retain their numbers and say Reachable on the tailnet only; copying
one copies the exposed port number. Dummy mode simulates browser opening and
includes both tailnet and unlinked fixtures.

A single click on a room card or row opens its details at once, with no wait;
keyboard activation does the same. There is no double-click shortcut. Connect and
Open in editor stay in the card's actions. Select mode and Cmd/Ctrl/Shift-click
select instead of opening. The `preferredAction` field is still read and written
in the cache and settings file for compatibility, but nothing uses it.

## Loading

There is **one** loading indicator in the app: the Avisi mark in the main panel
breathes while work the user asked for is in flight (`shellBusy()` in `app.ts`,
held to a cycle boundary by `keepMarkBreathingUntilCycleEnds`, over
`core/services/page-loading.ts` and `CliConsoleService.isRunning`;
`.main-panel.is-loading` in `app.css`). That is three things — a screen's first
load, a Refresh, and any command in the activity log — and screens render
nothing while they wait for the first of them.

The main landmark's `aria-busy` follows `PageLoadingService.active()` directly.
It becomes false as soon as page data finishes loading, while the decorative
`.is-loading` class can remain until the 5.6-second breath cycle ends. Browser
tests wait for `aria-busy="false"`, not the animation class.

Commands are included because the activity indicator in the sidebar footer is a
dot in a corner of a panel that stays closed: a twenty-minute playhouse create
was invisible from every other screen. It is the same rule as the log's, so the
two always agree.

What is excluded is everything nobody asked for. The background room poll never
reaches `PageLoadingService`, the fifteen-second playhouse poll passes
`background`, and commands only reach the log when they carry an operation id,
which polled reads do not. A poll that pulsed the mark would blink it every ten
seconds for as long as a room was starting up — the state where the indicator
most needs to mean something.

There is no separate global Working message: room state, notification banners
and the Activity indicator provide progress alongside the breathing mark.

They used to say it themselves — a grid of shimmering skeleton cards on the
room list, a centred spinner on the other three — which redrew the whole
content area to announce a wait usually under a second, and put a card-shaped
placeholder where cards were about to appear.

`runAndShowIndicatorIf(showIndicator, work)` takes the decision explicitly, because only a read with
nothing behind it counts: the background room poll, the fifteen-second
playhouse poll and the Refresh buttons all run behind content that is already
on screen, and Refresh has its own spinner. A screen that renders nothing still
owes a screen reader the word — hence the `.sr-only` status line in each
loading branch.

## Design

Form and flow patterns (Easy and Advanced, quiet text, search-first pickers): see [Design](DESIGN.md).

The grid card has a slim dark header: the pin, the name and the status chip on
one row, and under the name the owner (only when it is not you), the short image
and the age, with the outdated badge and a **Disposable** tag for an ephemeral
disk at the right. The body is usage first; without usage the disk size joins
the sub line, and a stopped persistent room says its files are kept. Connect is
followed by icon-only Open in editor, Stop and Copy SSH host buttons, then the
overflow menu. The host itself is not printed on the card; details show it.

A dense operational console, not a landing page: persistent navigation, compact
cards exposing status/owner/image/age with direct actions, drawers for
creation and editing, dialogs for short decisions, typed confirmation for
deletes.

An empty screen offers one next step. An empty playhouse offers "Create your
first playroom", which opens the create drawer in Easy mode whatever mode was
remembered; with a search or filter active it says nothing matches and offers
Clear filters instead. An organisation without playhouses offers "Create a
playhouse", "Switch organisation" and "Switch context". Each opens the playhouse
chooser with its own field focused, through the chooser's `initialField` input.
The hint under the playhouse table ("Don’t see your playhouse? It may be in
another organisation or context.") offers the same two switch buttons.

The playroom delete dialog lists what goes with the room, one line each, through
the dialog's `consequences` input: the home folder with its size, and whether its
storage is persistent or ephemeral. `listDeleteConsequences()` builds the list
from what the room reports only: it omits an unreported size and leaves out the
storage line unless the type is persistent or ephemeral. A missing `DiskType` stays unreported:
room details folds the Storage type row and shows **Not reported** when expanded,
the card shows no Disposable tag, and Create similar leaves the storage kind at
its configured default. `playroom list` reports no workspace namespace, so none is listed.

The shell's styles are four component stylesheets rather than one, listed in
`styleUrls` on the App component: `app.css` (the frame), `app-sidebar.css`,
`app-toast.css` and `app-main-panel.css` (the panel and the brand mark in it).
They are component-scoped, not shared — nothing else imports them. Genuinely
shared styles still live in `shared/styles/`.

The mark itself is two masked layers on `.main-panel` (`app-main-panel.css`): `::after` is
the watermark, `::before` is the brand gradient and the highlights that sweep
through it while `is-loading` is set. The SVG is a CSS mask rather than an
image, so one asset covers both themes and the colour comes from tokens —
`AvisiLetterDark.svg` is no longer referenced. There is no glow around the
silhouette because masking is applied after filters, so a drop-shadow on either
layer is cut away by the mask that shapes it.

Tokens live in `src/app/shared/styles/_tokens.css` (`--primary` Avisi deep blue
`#003345`, `--cyan` `#1199bb`, `--accent` `#1dd478`, plus surface and status
colours); the PrimeNG preset is in `src/app/app.config.ts`. Frontend brand
assets are in `public/brand/`; the macOS app-icon layer is kept inside the
required `build/appicon.icon/Assets/` package.

Dark mode is the default, applied by toggling `.app-dark` on `<html>`; PrimeNG
is configured to use that as its dark selector. The native window background is
set from the same choice, so the window does not flash the wrong colour at
startup or tear at the edges during a resize.

Avoid marketing sections, hero layouts, decorative graphics and nested cards.
The screens are used repeatedly, all day.

Overlay chrome lives in `shared/styles/_overlays.css`. Both the drawer and the
dialog are floating rounded panels with a dark gradient header, and both need
the same two rules to look it: `border: 0` on the panel — PrimeNG's own 1px
surface-200 hairline reads as a pale outline tracing the corners of a dark
header — and the panel's radius repeated on the header's top corners, or the
panel's light background shows through the curve.

A field offers **one** place to type. An editable `p-select` already accepts
free text in its trigger, so PrimeNG's `[filter]` — a second search box inside
the overlay — is not used with it; `appTypeToFilter`
(`shared/directives/type-to-filter-select.ts`) narrows the list from the
trigger instead, using the same `filterBy` fields.

On the Defaults screen, a value that is no longer the built-in one is shown in
green on the control itself — the slider range and handle, the current value,
the control's border — and the built-in reference beside it gains contrast so
the two can be compared. The source tag says where an override came from;
colour says that there is one, which a badge at the far left of the row did not
convey. Unsaved edits stay a separate, cyan state: a saved override has to
remain visible after the dirty tint clears.

Defaults sliders move continuously between supported settings. Crossing a midpoint
changes the selected value; releasing snaps the thumb to that setting. Arrow keys
move one supported setting at a time, and Home/End select the track's endpoints.

## Naming

**A function name is a short sentence about what the caller gets.** Verb first,
and long is fine — `loadImageCatalogOnce()` over `load()`,
`typedTextMatchesTarget()` over `matches()`, `removeValueAt(index)` over
`remove(index)`. Someone who does not work on this app should be able to read a
call site and know what happens.

The convention already existed here before it was written down — in the test
names. `it('retains one blank row after removing the last value')` and
`TestRunRejectsArgvTheGUIMustNeverExecute` are exactly the standard, applied to
the thing being described rather than to the thing itself. **So: name the
function the way you would name its test.**

Two limits worth knowing.

**Go reads at the call site, not the declaration.** A Go name is package-
qualified, so `cli.Run`, `playroom.Delete` and `local.IsLoggedIn` are already
sentences and renaming them to `playroom.DeletePlayroom` only stutters. The rule
bites on unexported helpers, which have no package prefix to lean on — that is
where `validateArgs` became `rejectArgumentsTheGUIMustNeverRun` and `binary()` became
`pathToOwnExecutable()`.

**Framework names are contracts, not choices.** Angular lifecycle hooks
(`ngOnInit`, `ngOnChanges`), Wails binding methods and anything under
`bindings/` keep the name the framework expects.

### The same rule for everything else you name

A name that only its author can expand is a name that has to be looked up. So
the rule reaches past function names to every identifier written here.

**Receivers are their type in lowerCamelCase** — `commandArguments`, `runner`,
`app`, `exitError`. There is no judgement call per type and no abbreviating;
where the type name would shadow the type itself, the type was the thing worth
renaming (`capture` became `boundedBuffer`).

**Parameters, locals and fields get the word a reader would say out loud** —
`data` not `p`, `options` not `opts`, `room` not `r`, `interfaceCmd` not `ic`,
`workingDirectory` not `wd`, `mutex` not `mu`. Lambda parameters are not
exempt: `rooms.filter((room) => ...)`, not `(r)`.

**The exception is a genuine idiom, not merely a short name.** `ctx`, `err`,
`ok`, `got`, `want` and `i` as a loop index read identically to every Go
programmer, and spelling them out costs clarity rather than adding it. An
abbreviation that only looks idiomatic — `opts`, `mu`, `ph` — does not qualify.

**One concept, one name.** An operation id is `operationID` in Go and
`operationId` in TypeScript, on both sides of the Wails boundary and at every
layer in between. It was `opID`, `operationID`, `opId` and `runId` before, and
the only way to know they were the same value was to follow it through.

## Checks and house style

```sh
npm run check        # format:check + lint + build + test, fastest failure first
npm run format       # Prettier writes the formatting
npm run lint:fix     # ESLint writes what it can
npx playwright install chromium # once, to install the browser
npm run e2e         # Chromium flows against the dummy preview
```

Browser flow tests live in `frontend/e2e/`, with their server and Chromium project
configured in `playwright.config.ts`. `npm run e2e` (or `make e2e` from the root)
starts `npm run dev-dummy` on `127.0.0.1:4200`; locally it reuses an existing server,
which must be this checkout's dummy preview. CI always starts its own server.
Each test has an isolated browser context; dummy mutations reset on reload.
Every new screen or flow gets a browser test using `getByRole` or `getByLabel`
and assertions on user-visible results. Angular's unit-test include pattern is
relative to `src/`, and `tsconfig.spec.json` only includes `src/` and bindings,
so the browser specs are excluded from the unit-test run. `make check` stays
separate from `make e2e`. Prettier and ESLint check the browser specs too.
The HTML report is in `frontend/playwright-report/`; open it with
`npx playwright show-report` from `frontend/`. CI uploads it on failure and records
a trace on the first retry.

Prettier owns formatting and nothing in `eslint.config.mjs` reformats code, so
the two never fight over a line. ESLint additionally enforces the casing half of
the naming rule above; the sentence half is a review matter, because no linter
can see it.

Accessibility rules are errors: labels use `for` and native `id` or PrimeNG
`inputId`, and interactive elements have keyboard access. Icon buttons pass
`ariaLabel` to the inner PrimeNG button. Informational tooltips use
`tooltipEvent="both"` and have a keyboard focus target.

Field hints and inline errors have IDs referenced by `aria-describedby`;
`FieldDescriptionDirective` forwards descriptions to PrimeNG's inner control.
Errors use `role="alert"`. The Connect dialog footer uses the same value for its
visible label and `ariaLabel`, including **Connect again** after an allowlist
update. Image selects keep the accessible name **Image** as
the selected value changes. `PageHeadingDirective` focuses the destination's
heading when it renders, including asynchronously loaded details, while an
open modal keeps focus. A persistent polite live region announces reported
room status changes; initial loads and unchanged polls stay quiet.

`npm run test:contrast` measures text tokens against all three content surfaces
in both themes and status text against the brightest fixed dark header stop.
It also checks PrimeNG muted, placeholder and floating-label text tokens,
which reuse `--tx-3` (hovered muted text uses `--tx-2`) in both themes instead
of Aura's lighter surface palette. Secondary text buttons use `--tx-2` through
the button preset; their dark pressed background uses `--surf-3` so the label
keeps its contrast. The check covers normal, hover and pressed states.
It runs inside `npm run check`.
Brand fill colors stay separate from text colors. Axe browser tests in `e2e/accessibility.spec.ts` cover every route and
the create drawer in both themes; run them with `npm run e2e`.

`bindings/` is excluded from both tools. It is generated, and formatting it
would only be undone by the next `wails3 generate bindings`.

`src/test-setup.ts` (wired up as `setupFiles` on the test target in
`angular.json`) clears the intervals a test file leaves running when it ends.
It exists for one of them: the Wails runtime polls for a browser window for
five seconds after it is imported, and once a file's DOM is torn down that poll
throws `window is not defined` into whichever file is running next — failing a
suite that has nothing to do with it, and only when the timing lines up.

## Keeping the UI in step with the backend

`core/services/input-coverage.spec.ts` requires every field on a generated input
model to be either wired to a control or listed as deliberately unwired, with a
reason. The models are generated from the Go structs, so a flag added on the Go
side fails this test until someone gives it a control or writes down why not.

Go argument tests check serialization; this test accounts for the input fields
exposed by those builders. Neither checks against the private CLI command tree
in this standalone repository. See [`ARCHITECTURE.md`](ARCHITECTURE.md#coverage-and-its-limits).

**What these tests cannot see** is whether anything opens the control. The Play
dialog wired all fifteen of its fields, passed this test, and sat unreachable in
a shipping build because the button that opened it had been removed. If you add
a screen, add the way in at the same time.

## Keyboard shortcuts and native menus

`ShortcutsService` owns the shared `APP_ACTIONS` action labels, shortcut registry,
the keyboard listener and the `menu:action` listener. The `?` overview renders that registry in the shell.
Page callbacks that change plain fields must notify Angular with `markForCheck()`;
service listeners do not mark the page like a template event does.
Shortcuts are ignored while typing, composing text, repeating a key, using other
modifiers, or while an overlay is open. App accelerators are consumed even when
guarded, so ⌘R never falls through to a webview reload.

| Keys    | Action                                                       |
| ------- | ------------------------------------------------------------ |
| ⌘K      | Command palette                                              |
| ⌘N      | New Playroom                                                 |
| ⌘R      | Refresh the current room list, room detail or playhouse list |
| ⌘,      | Settings                                                     |
| ⌘1 / ⌘2 | Playrooms / Playhouses                                       |
| ⌘F      | Focus the current screen's search, where available           |
| ?       | Keyboard shortcut overview                                   |
| c / /   | New Playroom / search on Playrooms only                      |

The desktop menu supplies About, Settings and Quit; File → New Playroom;
View → Refresh, Focus Search and Theme (Light, Dark, System); Go → Playrooms,
Playhouses and Defaults; the standard Edit and Window menus; and Help → Keyboard
Shortcuts, Documentation and Report an issue. Native app actions emit events to
the same frontend dispatcher as keyboard shortcuts. About, Quit, Edit and Window
use native Wails roles. Refresh has a native ⌘R accelerator instead of the reload
role. Its WebKit precedence needs verification in the desktop build.

Routes declare screen titles. `WindowTitleStrategy` sets both the document and
native title through `wailsApi`: `demo — Playrooms` for a room,
`Playrooms — demo` for a selected playhouse's list, and the screen name elsewhere.
It also updates the list title when the playhouse changes without navigation.
The dummy API sets `document.title` and opens Help links in a browser tab.

## Idle stop warning

`core/services/idle-stop-warning.ts` warns before acloud stops one of your idle
playrooms. It reads the room list the app already polls (`PlayroomStateService`)
and checks the clock every 30 seconds in between. For your own Ready rooms with
`idleStop.state = on` and a `stopsAt` less than 10 minutes away it shows one
notice per room and `stopsAt`, and a desktop notification: **my-room stops at
14:30 if it stays idle**, with **Keep running 2 hours** (`playroom hold --for 2h`
through `PlayroomLifecycleService.hold`) and **Dismiss**. A warning disappears
when the stop moves (a hold, new activity) or passes. Rooms of other users and
the states `off`, `no-reporter` and `unknown` never warn.

When a room changes to Stopped (idle) between two reads (`idleStop.stoppedAt`
set), a notice says **my-room was stopped for being idle at 14:30**, with
**Start** and **Connect** (the room's connect flow, which starts a stopped room
itself). A room that was already stopped when the app first read it says
nothing, so a laptop that wakes up after the stop shows only this notice. The
notices use `shared/components/idle-stop-notices/`. The polling delays in
`playroom-lifecycle.ts` stay under half the 10-minute lead (a spec checks it).

Settings → Notifications → **Warn before idle stops** (on by default, stored in
the local cache) turns the warning off; the "was stopped" notice stays. With an
acloud older than 0.42.0-beta.3 the section also says **Update acloud to let
idle playrooms stop by themselves**; nothing else changes, the room just does
not stop. Keeping a room running is the hold in the room menu (**Keep
running…**) or the idle timeout in the edit drawer; the app has no schedule of
its own.

Settings files from before this change carry an `eveningStop` section: import
reads and ignores it, and export no longer writes it.

In the dummy preview `?idle=warning` makes api-development stop in 9 minutes;
`?idle=stopped` does the same and stops it for being idle on the first read
more than 3 seconds after the first one.

### Command palette

⌘K opens `shared/components/command-palette/`. It searches screen and action
labels, rooms in the current playhouse, and a fresh playhouse list. It loads
the room list through the lifecycle service if the selection has not loaded yet.
Case-insensitive subsequences match; recently used matches come first, then
contiguous matches before scattered letters. Recent items stay in memory for the
session (up to twenty); scope and playhouse are part of room identities.

Arrow keys wrap the selection, Enter runs it, and Escape dismisses the palette.
The search combobox exposes its active listbox option to assistive technology.
Actions wait until the palette has closed and restored focus. Screen, create,
refresh and theme actions use the shortcut/menu dispatcher; room actions use the
same connect/open dialog and lifecycle service as room cards, with the same
status and pending-operation guards. Direct playhouse choices select and navigate
like the chooser; Switch playhouse opens that existing chooser. Responses from
closed palettes are ignored and failed playhouse reads are shown inline.

The shared Connect/Open dialog handles Escape from its own controls, including
when opened by the palette. A select that consumes Escape keeps the dialog open.

## Version notices

`UpdatesService` checks at startup without delaying setup or room loading. App
updates appear as one compact sidebar entry below the acloud version. It opens
an **Available updates** popover with release notes, a copyable
`brew upgrade --cask acloud-playrooms`, and Dismiss for each update. acloud updates
are labelled **according to Homebrew**. **What's new** is the only page-level
update notice: it floats at the top right without shifting the header or page,
and waits while an idle stop notice is visible.
Settings → Updates → **Check for app updates** defaults to on and saves locally;
turning it off hides app update notices and prevents GitHub checks. Homebrew
checks remain local and read-only. `CacheState.lastSeenAppVersion` records the
running app version: a change after the first launch shows **What's new** once,
even when app update checks are off. Release links use the fixed public repository.

Dummy mode uses `?updates=available` for both available versions; add
`&channel=beta` to show the acloud-beta notice. Seed
`lastSeenAppVersion` in the dummy cache with a different version to show What's new.

Git token forwarding is off by default under Settings → Playrooms. In dummy mode,
enabling it illustrates per-repository token status without reading credentials.
Use `https://gitlab-unavailable.example/team/repo.git` to preview a blocked create
with a login remedy. Token consent stays device-local and is excluded from settings
export/import.

### Favourite repositories

`FavouriteGitRepositoriesService` keeps the shared favourites signal in local
repository settings (`acloud-playroom-gui-repository-settings`, with a separate
dummy key). Its first load migrates legacy `favouriteGitRepositories` from the
cache, saving before removing the old key. Later loads use only repository
settings. Dummy mode starts with example GitLab and GitHub favourites.

Settings export includes `favouriteGitRepositories`, an optional version 1 key.
Imports validate HTTPS URLs without credentials or refs, preview the changed
list, and replace it only after confirmation. An explicit empty list clears it;
older files with no key preserve the current favourites. Older app versions
that reject unknown keys cannot import new exports containing this field.

The repository dropdown lists favourites before recent URLs and marks entries
already in the form as **Added**. Settings → Playrooms → Favourite repositories
offers Remove even when neither repository search tool is available.
