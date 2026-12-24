# Working as a worker agent

A worker agent (Claude or Codex) reads this guide. It implements one GitHub
issue, or one chain of stacked issues, in its own git worktree. The
coordinator ([COORDINATOR.md](COORDINATOR.md)) reviews and merges the work.

Work alone. Workers never start other agents. Make routine choices yourself and
note them in the REPORT. Ask nothing the owner has already decided.

## Read first

- The issue (`gh issue view <n>`) and its roadmap issue.
- [CONTRIBUTING.md](../CONTRIBUTING.md), and the parts of
  [ARCHITECTURE.md](ARCHITECTURE.md), [BACKEND.md](BACKEND.md),
  [FRONTEND.md](FRONTEND.md) and [DESIGN.md](DESIGN.md) that you touch.
- The owner's general coding rules, `~/workspace/docs/coding-rules.md`. Where
  they differ from this repository's docs, the repository wins: here you do
  commit, push and open a draft pull request, and pull request descriptions are
  in English.

Use targeted reads (`rg -n`, `sed -n`), not whole folders. If the task grows
much larger than described, ship the core and list the rest in the REPORT.

## Setup

You run in a worktree that T3 Code prepared. Work only there.

- Don't run `npm ci`. Link the shared install:
  `ln -s ~/workspace/github/acloud-playrooms/frontend/node_modules frontend/node_modules`.
  If you truly need a new npm dependency, stop and say so in the REPORT.
- Before Go vet or tests: `mkdir -p frontend/dist && touch frontend/dist/.placeholder` (don't commit it).
- The `acloud` source, for flags, messages and JSON shapes, is read-only:
  `git -C ~/workspace/ame/acloud show master:<path>`. Never check out or change
  that repository.

## Checks

These work on this Linux machine:

```sh
make fmt-check
go vet -tags gui ./backend/... && go test -tags gui ./backend/...
CGO_ENABLED=0 go vet -tags gui,purego ./internal/gui/
CGO_ENABLED=0 go test -tags gui,purego ./internal/gui/
npm --prefix frontend run check
npm --prefix frontend run format:check
npm --prefix frontend run format:repo:check
```

- `internal/gui` `TestViewMenuRefreshesDataInsteadOfReloadingWebview` needs
  macOS; ignore it and mention it.
- **Bindings:** run
  `~/go/bin/wails3 generate bindings -f '-tags gui,purego' -clean=true`
  whenever exported Go types or App methods change, and commit the result.
  Never edit bindings by hand: CI fails on any difference.
- **e2e:** don't run the full Playwright suite; the coordinator runs it in
  review. One spec file you changed is fine. Update or add specs in
  `frontend/e2e/` for what you change: search them for every visible text, role
  or accessible name you changed, and add a spec for a new flow. Keep the dummy
  fixtures (`frontend/src/app/core/dummy/`) in step so the specs can pass.
- Put a time limit on anything that can hang (`timeout 10m …`). Start servers
  in the background and stop them by port. Never wait for input.

## Heartbeat

A watchdog flags a worker that makes no progress for 25 minutes.

- First: `mkdir -p ~/coordinator/heartbeat && pwd > ~/coordinator/heartbeat/<n>.worktree`
- At every step: `echo "$(date -u +%T) <step>" >> ~/coordinator/heartbeat/<n>.beat`
- If the same check fails three times for a reason you can't fix, or you are
  blocked, write `BLOCKED: <reason>` to the `.beat` file and finish with the
  REPORT. Don't loop.

## Visual check (any UI change)

- Serve the dummy preview on your own port, in the background:
  `cd frontend && npx ng serve --configuration dummy --host 127.0.0.1 --port <port>`.
  Stop it with `kill $(lsof -t -i :<port>)`. Only one server at a time.
- Screenshot:
  `cd frontend && node ~/coordinator/shoot.mjs http://127.0.0.1:<port> <route> <out.png> <light|dark> <width> <height>`.
- Take light and dark at 1280×800, one at 1024×768 and one at 760×800, before
  (on `development`) and after. Save them under `~/coordinator/shots/<n>/`,
  look at them, and fix what looks off. Never commit screenshots.

## Code rules

- Keep the app thin: every read and action is a real `acloud` command built
  with the argument builder in `backend/cli`; reads use `-o json`. Never call
  the Acloud API directly.
- One name per concept everywhere. Simple words, and long descriptive names
  instead of comments. Function comments are one line and say why.
- A fixed set of values is typed: a Go typed string with constants, a
  TypeScript union type.
- No magic: unknown stays unknown ("Not reported"), never 0 or a guess. No
  silent fallbacks.
- UI: follow the page's existing layout, PrimeNG components and CSS tokens
  ([DESIGN.md](DESIGN.md)). Short, plain texts. Both themes, keyboard and
  screen reader.
- Every logic change gets a unit test. Add dummy fixture data so the change
  shows in the dummy preview.
- Stay inside the issue's **Main files**. When you must touch another file,
  keep it minimal and name it in the REPORT. Don't refactor unrelated code.

## Git and the pull request

- Branch `feat/<n>-<slug>` or `fix/<n>-<slug>` from `origin/development`,
  unless your task names another base (a stacked issue).
- Stage files by name, never `git add -A` or folders. Don't commit
  `frontend/dist`, the `node_modules` link, `playwright.port.config.ts` or
  screenshots.
- Conventional Commit messages. **No AI attribution** anywhere: no
  Co-Authored-By trailer and no "Generated with" line.
- Before the pull request: `make fmt`, `npm --prefix frontend run format` and
  `npm --prefix frontend run format:repo`, then the checks above.
- Push and open a **draft** pull request:
  `gh pr create --draft --base <development, or your stack base> --title "<type>: <summary>" --body-file <file>`.
  For a stacked base, write "Stacked on #<pr>; merge after it" in the body.
  Never force-push, never merge `development` into your branch.
- The body is English and reviewable in 30 seconds:

  ```markdown
  ## What was the issue

  <max 5 lines>

  ## What has changed

  - <one change per bullet>

  <one mermaid flowchart LR, before → after, ending with `Before ~~~ After`; skip it for trivial changes>

  ## Changes

  | Area | What changed | Why | Where |
  | ---- | ------------ | --- | ----- |

  > [!note]
  > <what was tested, and what could not be tested here>

  Closes #<n>
  ```

  **Where** links to the file in the pull request diff:
  `https://github.com/avisi-cloud/acloud-playrooms/pull/<pr>/files#diff-<sha256 of the path>`.
  Fill them in after the pull request exists, with `gh pr edit --body-file`.

- Don't merge, don't mark the pull request ready, and don't watch it.

## Feedback

Apply review feedback on the same branch, run the checks again, push normal
commits, and post an updated REPORT.

## REPORT block

End your final message with this block, one per issue:

```
REPORT
issue: #<n>
pr: <url>
head: <sha>
checks run locally: <list with pass/fail>
e2e specs added/updated (not run): <list>
not run / could not test: <list>
bindings: <regenerated / none>
files outside Main files: <files or none>
screenshots: <folder or none>
open questions: <list or none>
PR <url>, head <sha>, checks and reviews <state>
```
