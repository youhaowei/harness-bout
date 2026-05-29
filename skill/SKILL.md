---
name: bout
description: Judge which AI harness best implemented a ticket, and track results over time. Use when one ticket has multiple competing implementations — several PRs or branches from different harnesses (Claude branch, Codex, Cursor) — and the user wants to know which is best, asks to "compare these PRs", "judge these implementations", "which harness won", "consolidate the PRs for this issue", or wants a scoreboard of which harness wins what kind of work. Adjudicates against the spec/ADRs (not taste) and records the verdict via the `bout` CLI for over-time tracking. Skip for reviewing a single PR (that's code-review) or for one implementation.
---

# bout

Adjudicate competing harness implementations of one ticket, against the spec, and
record the verdict so a scoreboard accrues over time.

**The full rubric is `JUDGING.md` in the harness-bout repo** (this skill is a symlink
into that repo; `JUDGING.md` sits one level up at `../JUDGING.md`). Read it — it is the
portable, cross-harness contract. This file is the Claude-Code entry point; the rubric
is the source of truth.

## Flow

1. **Gather** (your harness's own tools):
   - the **work item** (ticket: scope, AC, task type) — e.g. a Linear/Jira/GitHub issue
   - the **spec + ADRs** it must honor — wherever the project keeps them
   - the **candidate PRs/branches** and their **diffs** (read the core files)
2. **Judge** per `JUDGING.md`: per candidate → findings → pros/cons → aggregation tags
   (`traits`, `outcome`, `scopeFit`, `decisionsHonored/Violated`). Exactly one
   winner. Spec-fit over line-count; a named-decision violation is binary.
3. **Record**: assemble the bout JSON and run `bout log --json FILE` (or pipe to stdin).
4. **Report**: surface the prose verdict; confirm with `bout stats`.

## CLI

```bash
bout log --json bout.json     # record (validates: one winner, valid enums)
bout show <ticket|boutId>     # full judgment (audit the tags against findings)
bout list [--task-type X]
bout stats [--task-type X] [--harness Y]   # win-rate + failure-pattern tallies
```

If `bout` isn't on PATH, run it from the repo: `bun ~/Projects/harness-bout/src/cli.ts …`.

## Rules

- **Read the spec before ranking.** Disqualification comes from named spec/ADR
  decisions, not from your taste. No spec in hand → say so, judge on AC + scope only.
- **Ignore fixable nits when ranking** (stray files, lint, test leaks) — they're cons,
  not the decision. Rank on the implementation.
- **The CLI is a ledger, not a judge** — it stores; you reason. Never ask it to score.
- **Don't fabricate tags to aggregate.** Reuse existing `antiPatterns` where they fit;
  introduce a new tag only for a genuinely new failure mode.
