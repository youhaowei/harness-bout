# Feeding bout data into an estimation / retro system

**Status: proposal.** The producer side (`bout export`) is built and shipped. The
consumer side (a retrospective/estimation system reading it) is described here but **not
yet wired** — see *Why not wired yet* below.

This documents how a retrospective system that calibrates estimation can optionally use
`bout export` as one effort-proxy evidence source. It is written against the
`wystack-agent-kit:retro` skill as the concrete consumer, but the shape is general.

## The idea

A retro's **estimation-accuracy** analysis asks: *are ticket sizes predicting effort?*
It already uses proxies for "harder than sized" — review rounds, rework commits, diff
stat. **Bout data is another proxy of exactly this kind:** if a ticket needed a bout at
all, and especially if *every* candidate struggled, that is evidence the work was harder
than its size implied.

## The seam (producer side — done)

`bout export [ticket] [--task-type X]` emits a neutral, per-candidate projection:

```json
[{ "bout": "...", "ticket": "PROJ-123", "taskType": "debt",
   "candidateCount": 4, "candidatesWithWeakness": 3,
   "candidates": [ { "harness": "...", "model": "...", "outcome": "winner|runner-up|disqualified",
                     "scopeFit": "in|over|under", "strengths": ["..."], "weaknesses": ["..."] } ] }]
```

bout emits **only its own facts** — no effort score, no difficulty rating. The
interpretation below is entirely the consumer's. This is what keeps bout decoupled.

## The interpretation (consumer side — proposed)

**Difficulty comes from *consensus*, not *spread*.** A wide outcome spread (one model
wins, another is disqualified) is usually **harness/model variance**, not ticket
difficulty — e.g. a weaker model fumbling a routine task. The difficulty signal is
*everyone struggling*:

- **high** — most candidates have weaknesses **and** the winner won narrowly /
  with its own weaknesses, **or** multiple candidates were disqualified.
- **low** — at least one candidate sailed through clean (`weaknesses: []`,
  `scopeFit: in`); the work was tractable, the spread was about the harness.

Rough rule: `candidatesWithWeakness / candidateCount` high **and** ≥1 disqualified →
under-estimated; ≥1 clean candidate → size was probably right.

## How it slots into `wystack-agent-kit:retro`

1. **Gather (step 1)** — in addition to `calibration/`, `reviews/`, `findings/`, also
   run `bout export --task-type <type>` (or per-ticket) if the `bout` CLI is on PATH.
   Absent/empty → skip silently, exactly like a missing `reviews/` dir.
2. **Analyze (step 2), Estimation-accuracy row only** — fold bout consensus-struggle in
   as an additional "harder than sized" proxy, beside review-rounds/rework.
3. **Discipline — treat it as proxy-grade, like `reconstructed` records.** It feeds
   **only** the estimation row, never perspective-credibility or outcome-by-size. Any
   `tuning.json` delta resting on it must say so in its `why` ("incl. bout
   consensus-struggle signal — proxy-grade").

Only the intersection {tickets with a bout} ∩ {tickets with a grooming estimate} is
usable; expect that set to be small for a while.

## Why not wired yet

1. **n=1.** There is one bout. The retro estimation row needs ~8 tickets' worth, and
   only the intersection above is usable — likely empty today. Wiring an
   unvalidatable loop now would be speculative.
2. **Consumer repo discipline.** The `retro` skill lives in `wystack-agent-kit`
   (source at `~/Projects/wystack-agent-kit`, *not* the plugin cache — never edit the
   cache). When this is wired, the change goes in that source repo, on its own branch,
   when its tree is clean.

When enough bouted-and-estimated tickets exist, apply steps 1–3 above to the retro
source. Until then this proposal is the durable record of the design.
