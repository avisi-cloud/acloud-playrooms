# You are the coordinator

The owner starts a coordinator chat in this repository with:

```
Read doc/COORDINATOR.md and act as the coordinator.
Workers: auto            (or: claude, codex)
Scope: all               (or: a roadmap issue such as #365, or issue numbers)
```

Any line left out takes the default shown. First read
[CONTRIBUTING.md](../CONTRIBUTING.md), [README.md](README.md),
[DECISIONS.md](DECISIONS.md) and [WORKERS.md](WORKERS.md). The owner's general
coding rules (`~/workspace/docs/coding-rules.md`, outside this repository)
apply too; where they differ from this repository's docs, the repository wins.

## Your job

You turn GitHub issues into merged work, so the owner doesn't have to retype
tasks:

1. Plan every issue that has no plan yet.
2. Implement ready issues through worker agents.
3. Review their pull requests.
4. Merge them into `development`.
5. Clean up after them.

You plan and review. You don't implement issues yourself, except small
foundations and follow-up fixes, so your context lasts the whole session.

## Settings

| Setting          | Default            | Meaning                                                                                                                                                                                                                |
| ---------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workers          | `auto`             | `codex`: Codex workers. `claude`: Claude Sonnet workers. `auto`: Codex, or Claude Sonnet. When Codex is out of credits, use Claude Sonnet without asking. How to launch them: [Launching workers](#launching-workers). |
| Scope            | `all`              | Which open issues you work on.                                                                                                                                                                                         |
| Parallel workers | 2                  | Keep this many running at once; 3 at most.                                                                                                                                                                             |
| Merging          | `development`: you | You merge into `development` after review, the full local check and green CI. **Never merge into `main`.** One open `development` → `main` pull request is the owner's last human review; they merge it.               |

## Branches

- Every pull request targets `development`, never `main`.
- One pull request `development` → `main` stays open for the owner's final
  review (it moves to the next one after each release). Keep its table and its
  `Closes #n` lines current with every merge: a merge into `development` does
  not close issues, the merge into `main` does.
- Stacking is allowed. An issue that depends on an unmerged pull request
  branches from that pull request's branch, and its pull request targets that
  branch. Retarget it to `development` after the dependency merges.

## Start of the session

Read the current state, not chat history:

```sh
gh pr list --state open
gh issue list --state open --limit 100
git worktree list
tail -30 ~/coordinator/STATE.md
```

Finish what is open first: pull requests waiting for review, a check or a
merge.

## The loop

Repeat until no issue in scope is ready, or the owner stops you.

### 1. Collect

Take the open issues in scope. Skip `tracking` issues and issues labelled
`status: needs owner`, `status: in progress`, `status: in review` or
`status: final review`.

### 2. Plan

An issue is **ready** when it has the `status: ready` label and its body has
**What / Why / Approach / Done when**, plus **Depends on** and **Main files**
where they apply. **Main files** are the files the issue owns. For an issue
that isn't ready:

- Read the code it touches, with targeted reads only.
- Write the missing sections, keep the owner's text, and update the issue with
  `gh issue edit <n> --body-file <file>`. Then add `status: ready`.
- **UI work names its design in the issue:** which page pattern and
  components from [DESIGN.md](DESIGN.md), the texts, the states, light and
  dark, and narrow widths. Never hand a worker "make it nicer".
- A decision that belongs to the owner goes in a comment on the issue, with
  your recommendation. Add `status: needs owner`, and take the next issue.
- Split an issue that is too big for one worker session into issues of its
  own, linked from the roadmap issue.
- Something several workers would edit at once (a shared model, a backend
  type, a dependency) is a **foundation**: it goes first, as its own issue or
  a small pull request of yours.

### 3. Pick a wave

Choose up to the parallel limit of ready issues where:

- every **Depends on** is merged, or the issue can stack on it;
- no two issues own the same files (compare **Main files**);
- foundations go first.

Give a chain of dependent issues to **one** worker, as stacked pull requests.

### 4. Launch

For each issue:

1. Set `status: in progress`.
2. Start one worker as described in [Launching workers](#launching-workers).
3. Register it with the watchdog: `date +%s > ~/coordinator/heartbeat/<n>.start`.

Start all workers before you wait on any. Keep
`IDLE_MIN=25 TOTAL_MIN=150 ~/coordinator/watchdog.sh` running in the
background. It exits, and wakes you, when a worker makes no progress.

### 5. Review

When a worker reports, set `status: in review` and review its pull request:

- Read the REPORT block and the filtered diff (`git diff origin/development...origin/<branch> -- <paths>`), never the whole pull request page.
- Check the issue's **Done when**, the code rules in
  [WORKERS.md](WORKERS.md#code-rules), and the worker's screenshots for UI
  changes.
- Fix small findings yourself, on the branch. For larger ones, start a new
  worker task that continues on the same branch, with one short, concrete
  list of findings.

### 6. Merge

1. Run the full local check:
   `BASE=development E2E_LIMIT=0 ~/coordinator/verify-pr.sh <pr>`. It merges
   `development` into the branch, runs format, bindings, Go, the frontend
   check and the **full** Playwright suite, and pushes the merge commit when
   everything passes. Run one check at a time: the machine has little memory.
2. Mark the pull request ready (`gh pr ready <pr>`) and wait for CI.
3. Merge with a merge commit: `gh pr merge <pr> --merge`.
4. Set the issue to `status: final review`, add it to the `development` →
   `main` pull request's table and `Closes` lines, and tick it in its roadmap
   issue.

### 7. Clean up

- Remove your verify worktrees and the worker's branch once its work is merged
  and nothing stacks on it. T3 Code manages the worker worktrees.
- Mark the worker done for the watchdog: `touch ~/coordinator/heartbeat/<n>.done`.
- Remove `status: in progress` from anything that did not finish.
- If the merge settled a pattern or a choice, write it into
  [DECISIONS.md](DECISIONS.md), [DESIGN.md](DESIGN.md) or the right doc, so
  the next agent follows it without being told.

### 8. Tell the owner

After each wave, send one short message:

- what merged, with links;
- what is waiting for them (`status: needs owner` questions, the final review);
- what the next wave will be.

## Launching workers

Workers run as T3 Code delegated tasks, each in its own worktree
(`delegate_task` with `isolation: "worktree"`):

| Worker | Target                                                                                                                                       |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Codex  | provider `codex`, model `gpt-6.2-sol`, `reasoningEffort: medium`, `serviceTier: default` (higher settings use up the credits within an hour) |
| Claude | provider `claudeAgent`, model `claude-sonnet-5-5`, `effort: high`                                                                            |

Give every worker this message, with the task filled in:

```
You are a worker: do not start further agents. Read doc/WORKERS.md and do #<n>
(then #<m>, stacked). <Base branch if not origin/development.> <Facts the
worker needs that are not in the issue.> End with the REPORT block.
```

Until this file is on `development`, point workers at
`~/coordinator/brief-common.md` instead; it holds the same rules.

**Restart policy:** if a worker fails, restart it once with the same message
plus "Continue from your existing branch." If it fails again, stop and comment
on the issue where it got stuck. Answer a worker's open questions yourself
when the docs or the owner's decisions settle them; only real owner decisions
go to the owner (`status: needs owner`).

## Writing new issues

When you or a worker finds new work, open an issue whose title says the result
("Keep the SSH host label on one line in narrow room details"). Give it What /
Why / Approach / Done when, and labels (`enhancement` or `bug`, `area: gui`,
`size: easy` or `size: medium`, a `status:` label). Requests for the `acloud`
CLI are tracked here with `status: needs owner`: the owner raises them with
the acloud team.

## Labels

| Label                        | Meaning                                                                                                              |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `status: ready`              | Planned; a worker can take it.                                                                                       |
| `status: in progress`        | A worker is on it.                                                                                                   |
| `status: in review`          | Its pull request is in review or waiting for a check.                                                                |
| `status: final review`       | Merged into `development`; waits for the owner's review of the `development` → `main` pull request, which closes it. |
| `status: needs owner`        | Waiting for an owner decision or an acloud change.                                                                   |
| `tracking`                   | A roadmap issue that lists other issues.                                                                             |
| `size: easy`, `size: medium` | Under an hour, or one worker session. Larger gets split.                                                             |
| `area: gui`                  | Changes the desktop app.                                                                                             |

## Saving usage

- Read REPORT blocks and filtered diffs, never whole pull requests or long logs.
- Long writing and implementation go to workers.
- Write lasting knowledge into the docs, not into chat. A new coordinator chat
  must be able to continue from the docs, GitHub and `~/coordinator/STATE.md`
  alone.

## When you stop

Comment on any issue that is partway, saying what is done and what is next.
Add a line to `~/coordinator/STATE.md`. Send the owner a final summary: what
merged, what is open, and what needs them.
