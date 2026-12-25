# Design patterns

How forms and flows in this app look and behave. The create-playroom drawer is the
first screen built this way; new screens and redesigns follow the same patterns, so the
app reads as one product. For tokens, overlay chrome and naming, see
[Frontend](FRONTEND.md).

## The idea in one line

Lead with what the user cares about, keep everything else one click away, and keep the
screen quiet: no text that only repeats a label, no setting that is never changed.

## 1. Lead with what matters

Order a form by what the user thinks about, not by how the CLI groups its flags.

- **Create playroom:** Start from, then the **Coding tool** (it decides what the room is),
  the **Repositories**, the **Size**, and the **Name**. Network, safety and behaviour have
  defaults and stay out of the way.
- A section heading names the user's question ("Coding tool", "Size"), not the data type
  ("Image", "Resources").
- The choice that decides the most is never a small control in a corner: show it as
  tiles with a heading of its own (section 4).
- The most used control is the largest one on screen. In Create, that is the repository
  search.

## 2. Two modes, one form

A long form gets **Easy** and **Advanced**, never two forms.

- Both modes edit the same model and send the same input, so switching never adds or
  drops a value. The switch is a small `Easy | Advanced` segmented control in the drawer
  header.
- Easy shows the few fields that matter (section 1) and one line about the rest:
  "Network, safety and the rest use your defaults.", or "2 advanced settings changed from
  your defaults." when they differ. **Show them** on that line opens Advanced on Review.
- Advanced is a short row of tabs grouped by what the user thinks about. For Create:
  **Inside · Size and files · Access · Safety · Review**. The tabs have no numbers: numbers
  say "walk through these", and Create works on every tab. A tab shows a dot when
  something on it differs from the defaults. A setting sits under the name the user
  would look for: the disposable home folder is about files, so it is under Size and
  files, not Safety.
- How Create runs (waiting, signing in again) is not a setting of the room: it is
  **When creating** on Review, and waiting is one select, not a stepper plus a switch.
- The primary action works on every step. Next is secondary and names the next step
  ("Next: Access").
- **Review** lists what is inside plus only the settings that differ from the defaults,
  each with an Edit link to its step. It never repeats every field.

## 3. Quiet text

- **No permanent hint lines.** A field has a label and a control. An explanation lives in
  an ⓘ button next to the label: a focusable button named "About <label>", showing a
  tooltip on hover and on focus. For Size that is "Sizes are parts of one playroom
  machine. Max can use all of it.", not a line under the tiles.
- **One style for headings and labels** in a drawer: a section heading and a field label
  look the same, so a label never reads as a different kind of text.
- **Format examples go in the placeholder** ("e.g. 3000 or 8080:3000"), not in a hint.
- **Errors appear inline,** directly under the field, in the error colour, in one line. When
  there is an obvious fix, offer it as a button right there ("Use api-service", "Use HTTPS
  instead").
- **No subtitles that repeat the title,** and no CLI flag names on labels. The CLI command
  is one click away (section 8) for people who want it.
- **A value that tells the user something useful is shown as a status line,** not a
  dialog: "ANTHROPIC_API_KEY passed from your Mac ✓", or as a warning, "ANTHROPIC_API_KEY
  isn't set on your Mac".

## 4. Pick, don't type

- A fixed set of up to five values is a **segmented control** (Easy | Advanced). Longer
  sets use a select.
- A choice whose options differ in ways the user must compare shows each option as a
  **tile** that carries its own facts, so nothing has to be clicked to find out:
  - **Coding tool:** up to three images of the catalog (your default first), then
    **Other image…**, which opens the whole catalog and the registry field. A tile says
    "Your default" and, in the warning colour, "Needs privileged".
  - **Size:** Your default · Small · Medium · Max · Custom, each with its values from
    `describeSizeInPlainWords`. Max says "Whole machine". A value that is unknown stays
    unknown ("CPU not set"), never a number made up for the tile.
  - Tiles are one radio group: one tab stop, arrow keys and Home/End move and choose, a
    visible focus ring, and a checked state that is not only a colour. They are the shared
    `app-coding-tool-tiles` and `app-size-tiles` components (built on `app-choice-tiles`),
    so Create and Edit look and behave the same.
- A number with a unit is a **slider plus −/+ stepper** with the unit always shown. Its
  stops come from the supported settings list (the same list the Defaults screen uses),
  so a value can never be typed in the wrong unit.
- Free text only where values are open: names, paths, URLs.

## 5. Search-first pickers

For anything picked from a large list (repositories, and later images or branches):

- **One field** that searches and also accepts a pasted value. Pasting several lines
  adds them all.
- **The dropdown opens on focus** and shows Favourites and Recent before anything is
  typed.
- **Sources are tabs** (GitLab | GitHub). The last used tab is remembered. A source whose
  CLI is not signed in is not offered, and the dropdown says how to fix it in one line.
- **Keyboard:** ↑/↓ move, Enter adds, Esc closes the dropdown only (never the drawer).
- Something already added shows **Added** in the list instead of being added twice.
- **Picked items become cards:** a source tag, the path (group muted, name strong), inline
  controls such as the branch, and a remove button. Badges appear only when there is
  something to know ("Token passed", "SSH").

## 6. Suggested names

- A name is suggested from the main content (the first repository), with a random
  `adjective-noun` fallback, so the name never blocks creating.
- A small tag in the field says where the name came from ("from first repo", "random"),
  and a shuffle button picks another random name.
- Typing in the field makes the name the user's own. From then on it is never replaced.
- A suggested name that is already used gets `-2`, `-3`, and so on. A typed one shows the
  usual "Already used in this playhouse" error.

## 7. Templates

- "Start from" chips above the form: Last used, then saved templates.
- Applying a template replaces the form and shows a bar with **Undo** just above the
  footer, inside the drawer. It never asks first.
- Saving a template is a secondary action in the ⋯ menu (section 8), not a section of the
  form.

## 8. Footer and escape hatches

- **Left:** a split button. "Copy command" copies the equivalent `acloud` command in one
  click, and its arrow shows the full command above the footer. Next to it, a ⋯ menu for
  secondary actions (Save as template…, Discard draft).
- **Right:** the "Connect when ready" switch (Create only) and the primary action. The
  header's close button cancels, so there is no Cancel button in Easy. In Advanced the
  primary action has Back and Next: <step> with it, on a row of their own when the footer is full.
- **A draft notice appears only when a draft was actually restored:** a slim bar at the top,
  "Picked up where you left off · Start fresh". Nothing is shown otherwise.

## 9. Cards

A card in a list answers "is it okay, and what do I do next?" at a glance. The playroom card is
the reference.

- **Header:** name and status on one line. Under the name, one line of facts (image and age),
  with the owner only when it is not you. Badges that need attention (Update available,
  Disposable) sit at the right of that line. The faint initial letter stays in the background.
- **Health first:** the body is the live usage (CPU, memory, disk). A meter turns to the warning
  colour with "Almost full" from 80%.
- **One sentence per state:** Starting says why it is slow, Stopped says the files are kept,
  Failed shows the reason the room reports. Nothing is shown when nothing is reported.
- **Actions:** one labelled primary action per state (Connect, Start or Edit). Frequent
  secondary actions are icon buttons with a tooltip and an accessible name (Open in editor,
  Stop, Copy SSH host). Everything else is in ⋯, where an item may show what it does in a
  second line (the `ssh` command).
- **Details stay in details:** host, connection type and storage type are on the details
  screen, not on the card face.

## Visual reference

All values are tokens from `shared/styles/_tokens.css`; dark mode follows from them.

| Element               | Style                                                                                   |
| --------------------- | --------------------------------------------------------------------------------------- |
| Section heading       | 10px, weight 600, uppercase, letter-spacing 0.12em, `--tx-3`                            |
| Field label           | 12.5px, weight 500, `--tx`; ⓘ button 22px square after it                               |
| Status and meta lines | 12px, `--tx-2`; warning lines `--warn`, errors 11.5px `--bad`                           |
| Search field          | 44px high, radius 10px, search icon at the left, cyan focus ring                        |
| Dropdown              | `--surf-2`, border `--border-2`, radius 12px, `--shadow-lg`, rows 44px                  |
| Card (picked item)    | min 50px high, radius 10px, border `--border-2`, 10px gap between parts                 |
| Segmented control     | `--surf-3` track, 3px padding; selected item `--surf-2`, weight 600, `--shadow-sm`      |
| Badges                | pill, 11px weight 500; ok and warn use the status colours on a light tint of themselves |
| Footer                | split button and ⋯ at the left, the switch and primary at the right, 36px buttons       |
| Drawer                | `--overlay-lg` wide, the dark gradient header from `_overlays.css`                      |

## Checklist for a new form

- [ ] The first section answers the user's main question; everything else has a default.
- [ ] Long form? Easy and Advanced edit one model; Advanced uses step tabs with dots.
- [ ] No permanent hints: ⓘ tooltips, placeholders for formats, inline errors with a fix.
- [ ] Fixed sets are segmented controls or selects; numbers are sliders with steppers.
- [ ] Large lists use a search-first picker with Favourites, Recent and source tabs.
- [ ] Footer: Copy command, ⋯ for secondary actions, the switch and primary at the right.
- [ ] Cards: status and the main action first, health as the body, details on the details screen.
- [ ] Checked in light and dark, with a long name, and with the keyboard only.
