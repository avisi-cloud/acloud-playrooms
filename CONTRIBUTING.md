# Contributing

Start with the [README](README.md) for the product and
[architecture](doc/ARCHITECTURE.md) for the implementation.

## Local setup

Use macOS, Xcode Command Line Tools (`xcode-select --install`), the Go toolchain
in `go.mod`, and Node.js from `.nvmrc`. With nvm installed:

```sh
nvm install
npm --prefix frontend ci
make build
make check
```

`make build` installs the matching Wails CLI, generates the JavaScript bindings,
builds Angular, and packages the native application. `make dev` starts live
development. See the README for using a local `acloud` checkout.

The tests use fake commands and temporary configuration. They do not need an
Acloud account, access to the private CLI source, or a running cluster.

## Browser flow tests

Playwright drives the real Angular UI with the dummy adapter, without an Acloud
account, CLI or cluster. Install Chromium once, then run from the repository root:

```sh
(cd frontend && npx playwright install chromium)
npm --prefix frontend run e2e
# or: make e2e
```

The tests start `npm run dev-dummy` at `http://127.0.0.1:4200` automatically.
Locally an existing server at that address is reused; make sure it is the dummy
preview for this checkout. Each test gets an isolated browser context and fresh
fixtures; simulated room changes reset on reload.

Add a test in `frontend/e2e/` for every new screen or flow. Use accessible roles
and labels, and wait for visible results rather than fixed delays. Unit tests
stay under `frontend/src/`; browser tests run separately from `make check`.
Open the HTML report with `cd frontend && npx playwright show-report`.
CI runs Chromium tests on Ubuntu and uploads the report on failure, with a trace
from the first retry.

## Check the acloud commands in the app

Run `make check-acloud-commands` after you add or change an `acloud` command or
flag that the app shows or runs. It needs `acloud` on your `PATH` (or
`ACLOUD=/path/to/acloud`), so CI does not run it; the CI check
`npm --prefix frontend run test:acloud-commands` only tests the script itself.
It reads the texts in `frontend/src` and the command builders in `backend`, and
asks `acloud ... --help` whether each command and flag exists. It never runs the
command itself, changes nothing and needs no sign-in.

## Before opening a pull request

```sh
make fmt
npm --prefix frontend run format
npm --prefix frontend run format:repo
make check
```

Commit regenerated `frontend/bindings/` whenever exported Go inputs or methods
change. Do not edit generated bindings by hand. `make build` regenerates them;
GitHub checks that the generated output agrees with what was committed.

For packaging changes, also run `make release-snapshot` on macOS with
[GoReleaser v2](https://goreleaser.com/install/) installed. This builds and checks
the actual download archive without uploading anything.

## What CI runs

Runners are limited, so a pull request only runs the checks its changes need.
Open a pull request as a draft while you work, and mark it ready for review
when it is done.

| The pull request                                                            | Runs                                                       |
| --------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Is a draft, or changes only the frontend                                    | Frontend checks and browser flow tests (Ubuntu)            |
| Changes Go code or the bindings                                             | Also gofmt, the bindings check, vet and race tests (macOS) |
| Changes `go.mod`, `Makefile`, `build/`, `scripts/`, GoReleaser or workflows | Also the full release rehearsal (macOS)                    |

Every push to `main` runs everything. **All checks passed** sums up the result
in one check.

## Pull request titles

Use a Conventional Commit title and squash-merge: the title becomes the commit
subject on `main`, and GoReleaser groups the release notes by its type. A title
it cannot parse ends up under "Others", so CI checks it. People most often leave
out the colon after the type, and `feat(gui) AME-1234 ...` parses as nothing.

| Title                                              | Meaning                |
| -------------------------------------------------- | ---------------------- |
| `fix: show failed connections in the activity log` | A bug fix              |
| `feat: add a playroom filter`                      | A new feature          |
| `feat!: change the supported CLI contract`         | A breaking change      |
| `docs: clarify installation`                       | Documentation only     |
| `chore(deps): update Angular`                      | Dependency maintenance |

Merging does not release anything. A maintainer releases by pushing a version
tag, as [RELEASING.md](doc/RELEASING.md) describes. While the app is below 1.0, features
and fixes bump the patch version; breaking changes bump the minor version.

## Keep the GUI thin

- Build and execute real `acloud` commands; platform behaviour belongs in the CLI.
- Generate command previews from the same Go arguments that execute.
- Keep credentials out of previews, logs, fixtures, and screenshots.
- Add argument tests and a reachable UI control when exposing a new flag.
- Keep imports independent of the private `acloud` module.

Frontend formatting uses Prettier; linting uses ESLint and angular-eslint.
Existing accessibility warnings are documented in [FRONTEND.md](doc/FRONTEND.md).
They are a backlog, not suppressed errors.

## License

Contributions are provided under the repository's [Apache-2.0 license](LICENSE).
Copyright and attribution notices must be preserved as required by that license.
