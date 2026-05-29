import { test, expect, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

// Each test gets an isolated DB dir. db.ts reads BOUT_DB_DIR at first getDb(),
// and the module memoizes the handle — so we set the env and re-import fresh
// per test via the query string cache-buster.
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "bout-test-"));
  process.env.BOUT_DB_DIR = dir;
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

async function freshDb() {
  // Cache-bust the import so each test binds a new memoized handle to its own dir.
  return import(`../src/db.ts?t=${dir}`);
}

function candidate(harness: string, outcome: string, extra: Record<string, unknown> = {}) {
  return { harness, outcome, ...extra };
}

test("round-trip: log then read back all three layers", async () => {
  const db = await freshDb();
  const bout = db.logBout({
    ticket: "T-1",
    taskType: "debt",
    verdict: "cursor wins",
    candidates: [
      candidate("cursor", "winner", {
        model: "composer-2.5",
        findings: ["clean move"],
        pros: ["true extraction"],
        cons: ["stray file"],
        antiPatterns: [],
        scopeFit: "in",
      }),
      candidate("codex", "runner-up", { model: "gpt-5.5", antiPatterns: ["dup"] }),
    ],
  });

  const read = db.getBout(bout.id);
  expect(read).not.toBeNull();
  expect(read.ticket).toBe("T-1");
  expect(read.candidates).toHaveLength(2);
  const winner = read.candidates.find((c: { outcome: string }) => c.outcome === "winner");
  expect(winner.harness).toBe("cursor");
  expect(winner.model).toBe("composer-2.5");
  expect(JSON.parse(winner.findings)).toEqual(["clean move"]);
  expect(JSON.parse(winner.pros)).toEqual(["true extraction"]);
});

test("ID collision: rapid back-to-back logs get distinct ids", async () => {
  const db = await freshDb();
  // Same ticket, same wall-clock second — must not collide on the PK.
  const a = db.logBout({ ticket: "T-1", candidates: [candidate("cursor", "winner")] });
  const b = db.logBout({ ticket: "T-1", candidates: [candidate("codex", "winner")] });
  expect(a.id).not.toBe(b.id);
});

test("supersede: re-judging drops the prior bout from stats, keeps it as history", async () => {
  const db = await freshDb();

  // Bout 1: cursor wins.
  db.logBout({
    ticket: "T-1",
    taskType: "debt",
    candidates: [candidate("cursor", "winner"), candidate("codex", "runner-up")],
  });
  let stats = db.getStats();
  expect(stats.totalBouts).toBe(1);

  // Re-judge with --supersede: codex now wins.
  db.logBout(
    {
      ticket: "T-1",
      taskType: "debt",
      candidates: [candidate("codex", "winner"), candidate("cursor", "runner-up")],
    },
    { supersede: true },
  );

  stats = db.getStats();
  // Counted once, latest verdict only.
  expect(stats.totalBouts).toBe(1);
  const codex = stats.winRate.find((w: { harness: string }) => w.harness === "codex");
  expect(codex.wins).toBe(1);
  const cursor = stats.winRate.find((w: { harness: string }) => w.harness === "cursor");
  expect(cursor.wins).toBe(0);

  // History preserved.
  expect(db.listBouts()).toHaveLength(1);
  expect(db.listBouts({ includeSuperseded: true })).toHaveLength(2);
});

test("stats: winRateByModel only includes candidates with a recorded model", async () => {
  const db = await freshDb();
  db.logBout({
    ticket: "T-1",
    taskType: "debt",
    candidates: [
      candidate("claude-code", "winner", { model: "opus-4.8" }),
      candidate("claude-code", "disqualified", { model: "sonnet-4.6" }),
      candidate("codex", "runner-up"), // no model -> excluded from winRateByModel
    ],
  });

  const stats = db.getStats();
  // claude-code fielded 2 candidates in 1 bout. Rate is per-BOUT: it entered one
  // bout and produced its winner -> 1/1 = 1. candidateAppearances keeps the
  // per-candidate view (2). This is the distinction the per-bout unit fixes:
  // multi-submitting to one bout must not dilute the rate to 1/2.
  const cc = stats.winRate.find((w: { harness: string }) => w.harness === "claude-code");
  expect(cc.wins).toBe(1);
  expect(cc.boutsEntered).toBe(1);
  expect(cc.candidateAppearances).toBe(2);
  expect(cc.rate).toBe(1);
  // Model view: opus won, sonnet didn't; the model-less codex row is absent.
  const models = stats.winRateByModel.map((m: { model: string }) => m.model).sort();
  expect(models).toEqual(["opus-4.8", "sonnet-4.6"]);
  const opus = stats.winRateByModel.find((m: { model: string }) => m.model === "opus-4.8");
  expect(opus.rate).toBe(1);
});

test("traits: aggregate per harness and model by tag+sentiment; antiPatterns fold in as weaknesses", async () => {
  const db = await freshDb();
  db.logBout({
    ticket: "T-1",
    taskType: "debt",
    candidates: [
      candidate("claude-code", "winner", {
        model: "opus-4.8",
        traits: [
          { tag: "spec-fit", sentiment: "strength" },
          { tag: "over-engineering", sentiment: "weakness" },
        ],
      }),
      // legacy antiPatterns path — folds into traits as a weakness
      candidate("cursor", "runner-up", { model: "composer-2.5", antiPatterns: ["scope-creep"] }),
    ],
  });

  const stats = db.getStats();

  // Per-harness trait tallies.
  const ccSpec = stats.traitsByHarness.find(
    (t: { harness: string; tag: string }) => t.harness === "claude-code" && t.tag === "spec-fit",
  );
  expect(ccSpec.sentiment).toBe("strength");
  expect(ccSpec.count).toBe(1);
  const cursorCreep = stats.traitsByHarness.find(
    (t: { harness: string; tag: string }) => t.harness === "cursor" && t.tag === "scope-creep",
  );
  expect(cursorCreep.sentiment).toBe("weakness"); // came in via antiPatterns
  expect(cursorCreep.count).toBe(1);

  // Per-model dimension exists too; model-less candidates are excluded.
  const opusOverEng = stats.traitsByModel.find(
    (t: { model: string; tag: string }) => t.model === "opus-4.8" && t.tag === "over-engineering",
  );
  expect(opusOverEng.sentiment).toBe("weakness");
  expect(opusOverEng.count).toBe(1);

  // Traits round-trip onto the candidate record too.
  const bout = db.getLatestBoutForTicket("T-1");
  const winner = bout.candidates.find((c: { outcome: string }) => c.outcome === "winner");
  expect(winner.traits).toHaveLength(2);
});

test("export: neutral per-candidate projection, no effort/difficulty scoring", async () => {
  const db = await freshDb();
  db.logBout({
    ticket: "T-1",
    taskType: "feature",
    candidates: [
      candidate("claude-code", "winner", {
        model: "opus-4.8",
        traits: [
          { tag: "spec-fit", sentiment: "strength" },
          { tag: "verbose-diff", sentiment: "weakness" },
        ],
      }),
      candidate("codex", "runner-up", { model: "gpt-5.5" }), // no traits
    ],
  });

  const [exp] = db.exportBouts({ ticket: "T-1" });
  expect(exp.ticket).toBe("T-1");
  expect(exp.taskType).toBe("feature");
  expect(exp.candidateCount).toBe(2);
  expect(exp.candidatesWithWeakness).toBe(1); // only the winner has a weakness
  // Per-candidate facts, traits split by sentiment.
  const w = exp.candidates.find((c: { outcome: string }) => c.outcome === "winner");
  expect(w.model).toBe("opus-4.8");
  expect(w.strengths).toEqual(["spec-fit"]);
  expect(w.weaknesses).toEqual(["verbose-diff"]);
  // Neutral: no effort/difficulty/score field leaks into the projection.
  for (const k of Object.keys(exp)) {
    expect(k).not.toMatch(/effort|difficulty|score|estimate/i);
  }
});

test("validation happens in the CLI, not db — logBout trusts its input shape", async () => {
  // db.logBout does not enforce one-winner (the CLI's validateBout does); this
  // just documents that the ledger is a thin store. Two winners insert fine here.
  const db = await freshDb();
  const bout = db.logBout({
    ticket: "T-1",
    candidates: [candidate("cursor", "winner"), candidate("codex", "winner")],
  });
  expect(db.getBout(bout.id).candidates).toHaveLength(2);
});
