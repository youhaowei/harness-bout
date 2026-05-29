# bout

Track which AI harness best implemented a ticket, and learn which wins what kind of
work over time.

A **bout** is one adjudication: the same ticket implemented by N harnesses
(Claude Code, Codex, Cursor), judged to a single winner against the spec, and recorded.
The judging is done by an agent following a shared rubric ([`JUDGING.md`](./JUDGING.md));
this CLI is the **ledger** — it stores verdicts and rolls them up. It does no reasoning.

## Why

Running the same ticket through several harnesses is cheap; knowing which one to trust
for *this kind of work* is the value. `bout` makes that legible: who wins by task type,
and each harness/model's recurring blind spots — built from exact counts, not vibes.

## Install

```bash
bun install
bun link          # puts `bout` on PATH
```

Requires [Bun](https://bun.sh). Storage is SQLite at `$BOUT_DB_DIR` or
`~/.harness-bout/bout.db` — zero setup, no daemon.

## Use

The judging agent (e.g. the `bout` Claude Code skill in [`skill/`](./skill)) gathers the
ticket, spec, and candidate PRs, judges per `JUDGING.md`, then records the result:

```bash
bout log --json bout.json              # record a bout (validates: exactly one winner)
bout log --supersede --json bout.json  # re-judge a ticket — supersedes prior bouts
bout show <ticket|boutId>              # full judgment (audit the tags vs findings)
bout list [--task-type X] [--include-superseded]
bout stats [--task-type X] [--harness Y]
bout export [<ticket>] [--task-type X]  # neutral per-candidate JSON for consumers
```

### The record — three layers

Each candidate carries **evidence → judgment → index**, written in one `bout log`:

1. **findings** — concrete, checkable observations from the diff
2. **pros / cons** — what the findings mean (the weighed judgment)
3. **aggregation tags** — `traits` ({tag, sentiment}), `outcome`, `scopeFit`,
   `decisionsHonored/Violated` — distilled from layers 1–2; this is what `stats` counts.
   `stats` leads with the trait profile (what each is good/bad at); win-rate is secondary.

`harness` is the tool (`claude-code` / `codex` / `cursor`); `model` is the tier it ran
(`opus-4.8`, `sonnet-4.6`, `gpt-5.5`, `composer-2.5`). They're orthogonal — `stats`
reports win-rate by harness *and* by model, because a harness's rate can look like a
coin-flip when it's really two model tiers with opposite outcomes.

See [`JUDGING.md`](./JUDGING.md) for the full rubric and the record schema.

## Consumers

`bout export` emits a neutral, per-candidate JSON projection of bout's own facts —
harness, model, outcome, scope-fit, and traits split by sentiment — for external
systems to interpret. It carries **no** effort/difficulty/score field on purpose: an
estimation or retrospective system can read `bout export` and decide, e.g., whether a
ticket was harder than its size implied — but that interpretation is the consumer's job,
not bout's. Difficulty, if derived, should come from *consensus* across candidates (did
they all struggle), not from spread (a wide spread is usually harness/model variance).

## Layout

```
src/db.ts     SQLite schema + ops (logBout, getStats, …)
src/cli.ts    command surface (log / show / list / stats / export)
JUDGING.md    the portable judging rubric — the cross-harness contract
skill/        Claude Code skill wrapper (symlink into ~/.claude/skills/bout)
test/         db round-trip + supersede + id-collision coverage
```

## Status

v0.1 — single-user local tool. SQLite only (no KB/embeddings); FTS5 keyword search over
verdicts is a possible later add.
