# Judging rubric — `bout`

The portable contract for judging a **bout**: the same ticket implemented by N AI
harnesses (Claude branch, Codex, Cursor, …), adjudicated to one winner against the
spec, and recorded for over-time tracking.

This doc is the **shared piece** every harness follows. Each harness gathers inputs
its own way (its own MCP/CLI access); the rubric and the `bout log` record shape are
what make verdicts comparable across harnesses. The reasoning is the model's job; the
`bout` CLI is a pure ledger.

---

## When to run

The user has one ticket implemented by multiple harnesses (multiple PRs / branches)
and wants to know which implementation is best — and to track that over time.

## Inputs to gather (however your harness can)

1. **The work item** — the ticket: scope, acceptance criteria, task type, blocking
   relations. (e.g. a Linear/Jira/GitHub issue.)
2. **The spec** — the design doc + ADRs/decisions the implementation must honor.
   (Wherever the project keeps it — a doc store, `docs/adr/`, the repo's agent config.)
   **This is load-bearing — the spec's named decisions are what disqualify a candidate,
   not taste.**
3. **The candidates** — each harness's PR/branch and its diff. Read the *core* files,
   not just the summary. Attribute each PR to a harness (see Attribution).

## Method (single-pass default)

For each candidate, in this order — each layer derives from the one above it:

### Layer 1 — Findings (the evidence)
Concrete, checkable observations from reading the diff. Not opinions.
> "the original module has 0 references to the new one — the extracted code is dead on
> the real path." / "the shared helper is re-exported from its new home — a true move."

### Layer 2 — Pros / Cons (the weighed judgment)
What the findings *mean* for this candidate. Pros = what it got right; Cons = what's
weak or disqualifying. Tie each back to a finding.

### Layer 3 — Aggregation tags (the index for stats)
Distill layers 1–2 into the structured fields the scoreboard counts:

- **`traits`** — **the primary signal.** Each is `{tag, sentiment}` where sentiment is
  `strength` or `weakness`. This is what `bout stats` leads with: *what is each
  harness/model good and bad at, across bouts.* More important than who won — a harness
  that loses can still be the one you reach for on a certain kind of task. Tag from the
  seed vocab (reuse so they aggregate; coin a new tag for a genuinely new behavior).

  **Tags MUST be portable — name the *behavior*, never the *domain instance*.** A tag has
  to be able to recur across bouts and across projects, or it's a tally of one. Name what
  the harness *did* in general terms, not the project-specific thing it did it to:
  - ✅ `clean-abstraction` (preserved required semantics while generalizing)
  - ❌ `close-code-parity` (WebSocket 4001/4002 — meaningless in any other project)
  - ❌ `forked-engine` ("engine" = this one task) → portable symptoms instead:
    `code-duplication` (two copies of the logic) + `dead-code` (the new copy never
    wired in). One domain-specific tag often unpacks into 2+ portable behaviors.

  Examples:
  - *strength:* `spec-fit`, `tight-diff`, `scope-discipline`, `rigorous-edge-handling`,
    `clean-abstraction`, `thorough-comments`
  - *weakness:* `over-engineering`, `verbose-diff`, `scope-creep`, `scope-overreach`,
    `duplicates-instead-of-refactors`, `dead-code`, `test-leak`, `stray-config`,
    `under-delivered`
- **`outcome`** — `winner` | `runner-up` | `disqualified`. Exactly one winner.
  **Secondary** to traits — it answers "which would I merge," not "what's each good at."
- **`scopeFit`** — `in` | `over` | `under`. Did it implement *this slice*, or
  over-reach (front-run a later task) / under-deliver?
- **`decisionsHonored` / `decisionsViolated`** — spec/ADR IDs. A violated *named*
  decision is usually disqualifying — say so in the cons (and as a `weakness` trait).

> `antiPatterns` (a plain string array) is still accepted for back-compat and folds in
> as `weakness` traits — but prefer `traits`, which also captures strengths.

### The verdict (bout-level)
One prose paragraph: the designs in contention, why the winner won, what disqualified
the losers. This is the human-readable fact; the tags are its index.

## Scoring principles

- **Spec-fit over line-count.** The biggest, most thorough diff can be the *worst* fit
  if it does the wrong thing. Read the task's verb — an "extract" slice that clones
  instead of relocating has failed, regardless of polish.
- **A named-decision violation is binary, not a deduction.** If the spec's "Not:" clause
  describes what a candidate did, it's disqualified — don't average it against nice code.
- **Ignore fixable nits when ranking.** Stray files, lint, test leaks are cons but don't
  decide the winner. Rank on the implementation.
- **Scope is judged against *this* ticket.** Implementing a future task's work is
  `over` scope-fit, even if the code is good — it's reconciliation debt.
- **Escalate (`--deep`) when** there are many candidates or the call is high-stakes:
  spawn one reader per candidate scoring independently, then synthesize.

## Recording — call the CLI

Assemble one JSON object and pipe it to `bout log`:

```bash
bout log --json /path/to/bout.json     # or: cat bout.json | bout log
```

**Re-judging a ticket** (a new candidate PR arrived, or you're revising a prior
verdict): pass `--supersede`. It marks every prior bout for the same ticket as
superseded — kept as history (`bout list --include-superseded`), dropped from
`bout stats` so the ticket is counted once with the latest verdict. Without it,
re-judging double-counts the ticket in the scoreboard.

```bash
bout log --supersede --json /path/to/bout.json
```

Shape (all arrays optional except as noted; exactly one `winner`):

```json
{
  "ticket": "PROJ-123",
  "taskType": "debt",
  "specRefs": ["design-doc", "ADR-7"],
  "judgedBy": "claude-code",
  "rigor": "single-pass",
  "verdict": "Two designs in contention…",
  "candidates": [
    {
      "harness": "claude-code", "pr": "42", "branch": "claude/extract-rate-limiter",
      "model": "opus-4.8",
      "outcome": "winner", "scopeFit": "in",
      "findings": ["original module untouched; preserved the error-signal distinction"],
      "pros": ["most faithful to the spec; clean reuse boundary"],
      "cons": ["largest diff; comment-heavy"],
      "traits": [
        { "tag": "clean-abstraction", "sentiment": "strength" },
        { "tag": "spec-fit", "sentiment": "strength" },
        { "tag": "verbose-diff", "sentiment": "weakness" }
      ],
      "decisionsHonored": ["ADR-7"],
      "decisionsViolated": []
    }
  ]
}
```

Then surface the prose verdict to the user and confirm `bout stats` reflects it.

## Attribution (PR → harness, and model)

`harness` is the **tool** (the agent/runtime); `model` is the **tier it ran**. They
are orthogonal — the same harness can run different models, and the same model runs
across harnesses. Record both when known; `model` is optional (omit if you don't know
what tier produced the PR).

The three harnesses (the tool): `claude-code`, `codex`, `cursor`.

Default `harness` by branch prefix (override if the user names them):
- `cursor/…` → `cursor`
- `codex/…` → `codex`
- anything else (e.g. `task-*`, `feat/*`, `claude/*` from a Claude Code session) → `claude-code`

`model` is the tier the harness ran. Known models: `opus-4.8`, `sonnet-4.6` (claude-code),
`gpt-5.5` (codex), `composer-2.5` (cursor). Source it from the commit's `Co-Authored-By`
trailer when present (`Claude Opus 4.8` → `opus-4.8`, `Claude Sonnet 4.6` → `sonnet-4.6`),
or from what the user tells you — a harness can run more than one model, so don't assume
the default tier. **Recording the model matters:** a harness's win-rate can look like a
coin-flip when it's really two model tiers with opposite outcomes — `bout stats`
reports `winRateByModel` to disambiguate exactly that.

## Reading the scoreboard

```bash
bout stats                      # trait profile (primary) + win-rate (secondary)
bout stats --task-type debt     # scoped to one task type
bout stats --harness codex      # one harness across all bouts
bout show PROJ-123              # the full judgment for a ticket (audit the tags)
bout list                       # all bouts
```

`stats` leads with the **primary** signal — `traitsByHarness` / `traitsByModel`: what
each is good and bad at (tag + sentiment, counted across bouts). Then the **secondary**
signal — `winRate` / `winRateByModel` (per-bout) and `winRateByType` ("who produced the
winner, by task type"), plus `violations` (named spec/ADR decisions broken). Counts are
exact SQL `GROUP BY`; the findings/pros/cons on each candidate are the audit trail.

---

## Worked example

> Task: *extract the rate-limiter into its own module so other services can reuse it.*
> A later ticket (call it T-next) owns rewiring the original call sites; this slice
> blocks it. **Scope ruling:** the original module must stay untouched here — that
> ruling decides several tags below. Four candidate PRs:
>
> - **#A** claude-code / `sonnet-4.6` — biggest diff, but the original module still had
>   **0** references to the new one: it *cloned* the rate-limiter into a new file while
>   the old path stayed live, and pre-defined an interface the next ticket owns. The
>   project's design doc has an explicit "Don't:" against exactly this parallel-copy
>   move → `disqualified`, `decisionsViolated: [the relevant decision]`, traits
>   `code-duplication` + `dead-code` (the new module is never wired in) + `scope-overreach`.
>   (Note how one vague "forked it" complaint unpacks into portable, separately-tracked
>   behaviors.)
> - **#B** codex / `gpt-5.5` and **#C** cursor / `composer-2.5` — both the correct minimal
>   design. #B left the shared helper in the original file (correct under the scope
>   ruling); #C *moved* it — mild creep into the next ticket's scope → trait `scope-creep`.
> - **#D** claude-code / `opus-4.8` — minimal design, original untouched, plus it kept a
>   required error-signaling distinction intact while generalizing behind the new
>   interface → trait `clean-abstraction`; most faithful to the spec → **winner**.
>
> Lessons this encodes: *spec-fit over line-count; a named-decision violation is binary;
> rule scope once and apply it to every candidate; record the model — the same harness
> (claude-code) produced both the winner (opus-4.8) and the disqualified entry
> (sonnet-4.6), which only the model dimension reveals.* And: watch for PR-body claims
> that critique a strawman — verify against the other diffs before crediting.
