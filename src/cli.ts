#!/usr/bin/env bun
import {
  logBout,
  getBout,
  getLatestBoutForTicket,
  listBouts,
  getStats,
  exportBouts,
  OUTCOMES,
  SCOPE_FITS,
  SENTIMENTS,
  type BoutInput,
  type CandidateInput,
} from "./db";

function parseArgs(args: string[]) {
  const flags: Record<string, string> = {};
  const positional: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = args[i + 1];
      if (next && !next.startsWith("--")) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = "true";
      }
    } else {
      positional.push(arg);
    }
  }
  return { flags, positional };
}

function out(data: unknown) {
  console.log(JSON.stringify(data, null, 2));
}

function die(msg: string): never {
  console.error(`error: ${msg}`);
  process.exit(1);
}

function readStdin(): string {
  try {
    return require("fs").readFileSync(0, "utf-8");
  } catch {
    return "";
  }
}

function validateBout(b: BoutInput) {
  if (!b.ticket) die("bout JSON: 'ticket' is required");
  if (!Array.isArray(b.candidates) || b.candidates.length === 0)
    die("bout JSON: 'candidates' must be a non-empty array");
  for (const c of b.candidates) {
    if (!c.harness) die("bout JSON: every candidate needs a 'harness'");
    if (!OUTCOMES.includes(c.outcome))
      die(`bout JSON: candidate '${c.harness}' has invalid outcome '${c.outcome}' (one of: ${OUTCOMES.join(", ")})`);
    if (c.scopeFit && !SCOPE_FITS.includes(c.scopeFit))
      die(`bout JSON: candidate '${c.harness}' has invalid scopeFit '${c.scopeFit}' (one of: ${SCOPE_FITS.join(", ")})`);
    for (const t of c.traits ?? []) {
      if (!t.tag) die(`bout JSON: candidate '${c.harness}' has a trait with no 'tag'`);
      if (!SENTIMENTS.includes(t.sentiment))
        die(`bout JSON: trait '${t.tag}' has invalid sentiment '${t.sentiment}' (one of: ${SENTIMENTS.join(", ")})`);
    }
  }
  const winners = b.candidates.filter((c: CandidateInput) => c.outcome === "winner");
  if (winners.length !== 1)
    die(`bout JSON: exactly one candidate must be 'winner' (found ${winners.length})`);
}

const HELP = `bout — track which AI harness best implemented a ticket

Usage:
  bout log [--json FILE] [--supersede]
                              Record a bout. Reads a bout JSON object from FILE
                              or stdin. --supersede marks any prior bout for the
                              same ticket as superseded (kept as history, dropped
                              from stats) — use when re-judging a ticket. Shape:
                              {
                                "ticket": "PROJ-123",
                                "taskType": "debt",
                                "specRefs": ["design-doc","ADR-7"],
                                "judgedBy": "claude-code",
                                "rigor": "single-pass",
                                "verdict": "prose summary…",
                                "candidates": [
                                  { "harness":"cursor", "model":"composer-2.5",
                                    "pr":"42", "branch":"cursor/…",
                                    "outcome":"winner", "scopeFit":"in",
                                    "findings":["…"], "pros":["…"], "cons":["…"],
                                    "traits":[{"tag":"tight-diff","sentiment":"strength"},
                                              {"tag":"scope-creep","sentiment":"weakness"}],
                                    "decisionsHonored":["ADR-7"], "decisionsViolated":[] }
                                ]
                              }
  bout show <ticket|boutId>   Show the latest bout for a ticket (or a bout by id).
  bout list [--task-type X]   List bouts.
  bout stats [--task-type X] [--harness Y]
                              Strengths/weaknesses per harness & model (primary);
                              win-rate + decision violations (secondary).
  bout export [<ticket>] [--task-type X] [--include-superseded]
                              Neutral per-candidate projection for external
                              consumers (e.g. an estimation/retro system). Emits
                              bout's own facts only — no effort/difficulty scoring;
                              the consumer interprets.

Storage: SQLite at \$BOUT_DB_DIR or ~/.harness-bout/bout.db
`;

const [command, ...rest] = process.argv.slice(2);
const { flags, positional } = parseArgs(rest);

switch (command) {
  case "log": {
    const raw = flags.json && flags.json !== "true"
      ? require("fs").readFileSync(flags.json, "utf-8")
      : readStdin();
    if (!raw.trim()) die("no bout JSON provided (use --json FILE or pipe to stdin)");
    let parsed: BoutInput;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      die(`invalid JSON: ${(e as Error).message}`);
    }
    validateBout(parsed);
    out(logBout(parsed, { supersede: flags.supersede === "true" }));
    break;
  }

  case "show": {
    const key = positional[0];
    if (!key) die("usage: bout show <ticket|boutId>");
    const bout = key.startsWith("BOUT-") ? getBout(key) : getLatestBoutForTicket(key);
    if (!bout) die(`no bout found for '${key}'`);
    out(bout);
    break;
  }

  case "list": {
    out(
      listBouts({
        taskType: flags["task-type"],
        ticket: flags.ticket,
        includeSuperseded: flags["include-superseded"] === "true",
      }),
    );
    break;
  }

  case "stats": {
    out(getStats({ taskType: flags["task-type"], harness: flags.harness }));
    break;
  }

  case "export": {
    out(
      exportBouts({
        ticket: flags.ticket ?? positional[0],
        taskType: flags["task-type"],
        includeSuperseded: flags["include-superseded"] === "true",
      }),
    );
    break;
  }

  case "help":
  case "--help":
  case "-h":
  case undefined:
    console.log(HELP);
    break;

  default:
    die(`unknown command '${command}' (try: bout help)`);
}
