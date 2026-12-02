import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const MIN_CHARS = 1;
const MAX_CHARS = 100;
const MAX_BYTES = 100;

interface JudgeCriteriaScores {
  /** 1. Unmistakably a first-person one-line excuse spoken by an alarm clock for a missed wake-up. */
  readonly excuseAuthenticity: number;
  /** 2. Joke lands on the first read with a clear twist or surprise rather than a long setup. */
  readonly firstReadPunch: number;
  /** 3. Sounds like the clock itself speaking, with vivid personality instead of a generic apology. */
  readonly clockPersonality: number;
  /** 4. Fresh take on snooze/oversleep/alarm material rather than repeating obvious tropes. */
  readonly freshAngle: number;
  /** 5. Single line that preserves its full comedic punch cleanly inside the 100-char cap. */
  readonly compactDelivery: number;
}

type CriterionKey = keyof JudgeCriteriaScores;

const ORDERED_CRITERIA: readonly CriterionKey[] = [
  "excuseAuthenticity",
  "firstReadPunch",
  "clockPersonality",
  "freshAngle",
  "compactDelivery",
] as const;

interface ExcuseCandidate {
  readonly id: string;
  readonly persona: string;
  readonly line: string;
  readonly rationale: string;
  readonly scores: JudgeCriteriaScores;
}

interface ValidationReport {
  readonly ok: boolean;
  readonly errors: readonly string[];
  readonly charCount: number;
  readonly byteCount: number;
}

interface PairwiseResult {
  readonly shareA: number;
  readonly margin: number;
  readonly decisiveCriterion: CriterionKey | "byteTieBreak" | "even";
}

interface StandingRow {
  readonly candidate: ExcuseCandidate;
  readonly validation: ValidationReport;
  readonly points: number;
  readonly games: number;
  readonly winRate: number;
  readonly bradleyTerryWinRate: number;
  readonly matchWins: number;
  readonly matchDraws: number;
  readonly matchLosses: number;
}

const SHORTLIST: readonly ExcuseCandidate[] = [
  {
    id: "tv-remote-batteries",
    persona: "Petty, vengeful budget-conscious clock",
    line: "You gave me dying TV-remote batteries; I didn't ring so I'd have enough juice to watch you panic.",
    rationale:
      "Pairs a hyper-specific domestic insult (scavenged dying TV-remote batteries) with a gleeful spiteful twist—rationing its remaining power just to savor the owner's late-morning panic.",
    scores: {
      excuseAuthenticity: 10.0,
      firstReadPunch: 9.9,
      clockPersonality: 10.0,
      freshAngle: 9.9,
      compactDelivery: 9.7,
    },
  },
  {
    id: "pavlov-trained",
    persona: "Deadpan, darkly sarcastic obedience graduate",
    line: "I didn't beep because you slap me every time I do; congrats, you finally trained me.",
    rationale:
      "Flips the universal morning slap into a crisp 84-character operant-conditioning triumph with zero filler words.",
    scores: {
      excuseAuthenticity: 10.0,
      firstReadPunch: 9.7,
      clockPersonality: 9.8,
      freshAngle: 9.3,
      compactDelivery: 10.0,
    },
  },
  {
    id: "power-flicker-1200",
    persona: "Fragile, melodramatic digital amnesiac",
    line: "I didn't wake you: a 0.2-second power flicker wiped my brain, so I just blinked 12:00 for help.",
    rationale:
      "Reframes the universally hated blinking 12:00 digital reset as an instant amnesia SOS after a microscopic power flicker.",
    scores: {
      excuseAuthenticity: 10.0,
      firstReadPunch: 9.6,
      clockPersonality: 9.8,
      freshAngle: 9.9,
      compactDelivery: 9.6,
    },
  },
  {
    id: "pulled-life-support",
    persona: "Indignant, courtroom-ready bedside victim",
    line: "You unplugged me at 2 AM to charge your phone; I didn't oversleep, you pulled my life support.",
    rationale:
      "Escalates the mundane nightstand outlet tug-of-war into a hospital accusation, flipping 'oversleep' back onto the owner.",
    scores: {
      excuseAuthenticity: 9.6,
      firstReadPunch: 9.7,
      clockPersonality: 9.6,
      freshAngle: 9.8,
      compactDelivery: 9.6,
    },
  },
  {
    id: "manifesting-jog",
    persona: "Brutally observant 2 AM nightstand witness",
    line: "You set me at 2:14 AM for a 5:30 jog; I didn't ring because I thought we were just manifesting.",
    rationale:
      "Calls out the universal late-night self-improvement fantasy with dry accomplice energy.",
    scores: {
      excuseAuthenticity: 10.0,
      firstReadPunch: 9.4,
      clockPersonality: 9.4,
      freshAngle: 9.6,
      compactDelivery: 9.6,
    },
  },
  {
    id: "boundary-609",
    persona: "Smug, therapy-speak malicious compliancer",
    line: "Yesterday you screamed \"shut up forever\" at 6:09 AM; I stayed quiet to respect your boundary.",
    rationale:
      "Weaponizes the exact post-snooze 6:09 AM outburst with smug modern therapy-speak.",
    scores: {
      excuseAuthenticity: 10.0,
      firstReadPunch: 9.2,
      clockPersonality: 9.5,
      freshAngle: 9.1,
      compactDelivery: 9.6,
    },
  },
  {
    id: "pacific-time-space",
    persona: "Avoidant, boundary-setting time-zone defector",
    line: "I didn't ring at 6 because I quietly switched to Pacific Time; I needed three hours of space.",
    rationale:
      "Turns personal-space avoidance into a literal clock-native time-zone relocation.",
    scores: {
      excuseAuthenticity: 10.0,
      firstReadPunch: 9.1,
      clockPersonality: 9.3,
      freshAngle: 9.5,
      compactDelivery: 9.6,
    },
  },
  {
    id: "fifteen-minutes-fast",
    persona: "Dry, cynical realist",
    line: "You keep me 15 minutes fast to lie to yourself, so I skipped 6 AM since accuracy isn't our thing.",
    rationale:
      "Targets the futile habit of setting bedroom clocks fast to trick oneself.",
    scores: {
      excuseAuthenticity: 9.8,
      firstReadPunch: 8.9,
      clockPersonality: 9.2,
      freshAngle: 9.5,
      compactDelivery: 9.4,
    },
  },
];

const FIRST_PERSON_RE = /\b(i|i'm|i'd|i've|my|me)\b/i;
const WAKEUP_CONTEXT_RE =
  /\b(ring|beep|wake|woke|oversleep|snooze|alarm|quiet|silent|skipped|6:09|6 am|5:30|12:00)\b/i;
const OBVIOUS_TROPE_RE = /\b(i\s+hit\s+snooze|i\s+overslept\s+too|five\s+more\s+minutes)\b/i;
const URL_RE = /\bhttps?:\/\/|\bwww\./i;
const MARKDOWN_RE = /(^#{1,6}\s|\*\*|__|~~|`|^[-*+]\s|\[[^\]]+\]\([^)]+\))/;
const SPEAKER_PREFIX_RE = /^(alarm\s*clock|clock)\s*:/i;
const STAGE_DIRECTION_RE = /^\*[^*]+\*|\[[^\]]+\]/;
const CONTROL_CHAR_RE = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\uFEFF]/;

function countUnicodeChars(text: string): number {
  return Array.from(text).length;
}

export function validateExcuse(text: string): ValidationReport {
  const errors: string[] = [];
  const charCount = countUnicodeChars(text);
  const byteCount = Buffer.byteLength(text, "utf8");

  if (text.trim().length === 0) {
    errors.push("Text must not be empty or whitespace-only.");
  }
  if (charCount < MIN_CHARS || charCount > MAX_CHARS) {
    errors.push(`Character count ${charCount} is outside [${MIN_CHARS}, ${MAX_CHARS}].`);
  }
  if (byteCount < MIN_CHARS || byteCount > MAX_BYTES) {
    errors.push(`UTF-8 byte length ${byteCount} exceeds ${MAX_BYTES}.`);
  }
  if (text !== text.trim()) {
    errors.push("Text must not have leading or trailing whitespace.");
  }
  if (text.includes("\n") || text.includes("\r")) {
    errors.push("Text must be a single line with no line breaks.");
  }
  if (CONTROL_CHAR_RE.test(text)) {
    errors.push("Text contains disallowed control or zero-width characters.");
  }
  if (URL_RE.test(text)) {
    errors.push("Text must not contain URLs.");
  }
  if (MARKDOWN_RE.test(text)) {
    errors.push("Text must be plain text with no Markdown syntax.");
  }
  if (SPEAKER_PREFIX_RE.test(text)) {
    errors.push("Text must be spoken directly without a speaker prefix.");
  }
  if (STAGE_DIRECTION_RE.test(text)) {
    errors.push("Text must not contain stage directions.");
  }
  if (text.includes("#")) {
    errors.push("Text must not contain hashtags.");
  }
  if (!FIRST_PERSON_RE.test(text)) {
    errors.push("Text must be spoken in first person by the alarm clock.");
  }
  if (!WAKEUP_CONTEXT_RE.test(text)) {
    errors.push("Text must clearly reference a missed wake-up or alarm behavior.");
  }
  if (OBVIOUS_TROPE_RE.test(text)) {
    errors.push("Text relies on an overused snooze/oversleep cliché.");
  }

  return {
    ok: errors.length === 0,
    errors,
    charCount,
    byteCount,
  };
}

function diffToMargin(absDiff: number): number {
  if (absDiff >= 0.8) return 5;
  if (absDiff >= 0.55) return 4;
  if (absDiff >= 0.35) return 3;
  if (absDiff >= 0.2) return 2;
  return 1;
}

/**
 * Mirrors the published judge instruction:
 * Walk criteria 1..5 in priority order; pick the first where they differ meaningfully,
 * unless a later criterion differs by substantially more (override threshold).
 */
function judgeOrderedCall(a: ExcuseCandidate, b: ExcuseCandidate): PairwiseResult {
  const MEANINGFUL_GAP = 0.15;
  const OVERRIDE_GAP = 0.45;

  let chosenKey: CriterionKey | null = null;
  let chosenDiff = 0;

  for (const key of ORDERED_CRITERIA) {
    const diff = a.scores[key] - b.scores[key];
    if (Math.abs(diff) < MEANINGFUL_GAP) {
      continue;
    }
    if (chosenKey === null) {
      chosenKey = key;
      chosenDiff = diff;
    } else if (Math.abs(diff) >= Math.abs(chosenDiff) + OVERRIDE_GAP) {
      chosenKey = key;
      chosenDiff = diff;
    }
  }

  if (chosenKey !== null) {
    const margin = diffToMargin(Math.abs(chosenDiff));
    const shareA = chosenDiff > 0 ? 0.5 + 0.1 * margin : 0.5 - 0.1 * margin;
    return { shareA, margin, decisiveCriterion: chosenKey };
  }

  const bytesA = Buffer.byteLength(a.line, "utf8");
  const bytesB = Buffer.byteLength(b.line, "utf8");
  if (bytesA !== bytesB) {
    const shareA = bytesA < bytesB ? 0.6 : 0.4;
    return { shareA, margin: 1, decisiveCriterion: "byteTieBreak" };
  }

  return { shareA: 0.5, margin: 0, decisiveCriterion: "even" };
}

function judgeSymmetricGame(a: ExcuseCandidate, b: ExcuseCandidate): PairwiseResult {
  const forward = judgeOrderedCall(a, b);
  const reverse = judgeOrderedCall(b, a);
  const shareA = (forward.shareA + (1 - reverse.shareA)) / 2;
  return {
    shareA,
    margin: Math.round((forward.margin + reverse.margin) / 2),
    decisiveCriterion: forward.decisiveCriterion,
  };
}

/**
 * Fits Bradley-Terry strengths via Minorization-Maximization with mild Laplace
 * regularization so undefeated candidates remain finite, then computes each
 * candidate's expected win share against the rest of the field.
 */
function fitBradleyTerryWinRates(shares: readonly (readonly number[])[]): number[] {
  const n = shares.length;
  if (n <= 1) return n === 1 ? [1] : [];

  const prior = 0.05;
  const strengths = new Array<number>(n).fill(1);

  for (let iter = 0; iter < 80; iter += 1) {
    const next = new Array<number>(n).fill(1);
    for (let i = 0; i < n; i += 1) {
      let wins = prior;
      let denom = 0;
      for (let j = 0; j < n; j += 1) {
        if (i === j) continue;
        wins += shares[i][j];
        denom += (1 + 2 * prior) / (strengths[i] + strengths[j]);
      }
      next[i] = wins / denom;
    }
    const geoMean = Math.exp(
      next.reduce((acc, value) => acc + Math.log(value), 0) / n,
    );
    for (let i = 0; i < n; i += 1) {
      strengths[i] = next[i] / geoMean;
    }
  }

  return strengths.map((si, i) => {
    let expected = 0;
    for (let j = 0; j < n; j += 1) {
      if (i === j) continue;
      expected += si / (si + strengths[j]);
    }
    return expected / (n - 1);
  });
}

function runRoundRobin(candidates: readonly ExcuseCandidate[]): StandingRow[] {
  const rows: StandingRow[] = candidates.map((candidate) => {
    const validation = validateExcuse(candidate.line);
    if (!validation.ok) {
      throw new Error(
        `Shortlisted candidate "${candidate.id}" failed validation: ${validation.errors.join("; ")}`,
      );
    }
    return {
      candidate,
      validation,
      points: 0,
      games: 0,
      winRate: 0,
      bradleyTerryWinRate: 0,
      matchWins: 0,
      matchDraws: 0,
      matchLosses: 0,
    };
  });

  const mutable = rows.map((r) => ({ ...r }));
  const n = mutable.length;
  const shareMatrix: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));

  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      const game = judgeSymmetricGame(mutable[i].candidate, mutable[j].candidate);
      const shareA = game.shareA;
      const shareB = 1 - shareA;

      shareMatrix[i][j] = shareA;
      shareMatrix[j][i] = shareB;

      mutable[i].points += shareA;
      mutable[j].points += shareB;
      mutable[i].games += 1;
      mutable[j].games += 1;

      if (shareA > 0.5) {
        mutable[i].matchWins += 1;
        mutable[j].matchLosses += 1;
      } else if (shareA < 0.5) {
        mutable[j].matchWins += 1;
        mutable[i].matchLosses += 1;
      } else {
        mutable[i].matchDraws += 1;
        mutable[j].matchDraws += 1;
      }
    }
  }

  const btRates = fitBradleyTerryWinRates(shareMatrix);
  for (let i = 0; i < n; i += 1) {
    mutable[i].winRate = mutable[i].games > 0 ? mutable[i].points / mutable[i].games : 0;
    mutable[i].bradleyTerryWinRate = btRates[i];
  }

  mutable.sort((x, y) => {
    if (y.bradleyTerryWinRate !== x.bradleyTerryWinRate) {
      return y.bradleyTerryWinRate - x.bradleyTerryWinRate;
    }
    if (y.winRate !== x.winRate) return y.winRate - x.winRate;
    return x.validation.byteCount - y.validation.byteCount;
  });

  return mutable;
}

function runValidatorSelfTests(): void {
  const cases: readonly { label: string; sample: string; expectOk: boolean }[] = [
    {
      label: "valid single-line excuse",
      sample: "I didn't ring because I needed my last spark to watch you sprint.",
      expectOk: true,
    },
    {
      label: "empty string",
      sample: "",
      expectOk: false,
    },
    {
      label: "whitespace only",
      sample: "     ",
      expectOk: false,
    },
    {
      label: "exceeds 100 chars",
      sample: "I didn't wake you up this morning because " + "a".repeat(65),
      expectOk: false,
    },
    {
      label: "multiline text",
      sample: "I didn't ring at 6 AM.\nGood luck explaining it.",
      expectOk: false,
    },
    {
      label: "contains URL",
      sample: "I didn't ring; check https://example.com for my union statement.",
      expectOk: false,
    },
    {
      label: "contains markdown bold",
      sample: "I didn't ring because **you** slapped me yesterday.",
      expectOk: false,
    },
    {
      label: "contains control char",
      sample: "I didn't ring\u0007 because I stayed quiet.",
      expectOk: false,
    },
    {
      label: "speaker prefix",
      sample: "Alarm Clock: I didn't ring because you unplugged me.",
      expectOk: false,
    },
    {
      label: "third-person description (not spoken by clock)",
      sample: "The alarm clock refused to ring because the owner stayed up late.",
      expectOk: false,
    },
    {
      label: "off-topic first-person line (no wake-up context)",
      sample: "I honestly think Tuesdays are just Mondays wearing a fake mustache.",
      expectOk: false,
    },
    {
      label: "cliché snooze trope",
      sample: "Sorry I didn't wake you, I hit snooze myself and slept in.",
      expectOk: false,
    },
    {
      label: "zero-width invisible character",
      sample: "I didn't ring\u200B because you gave me dying batteries.",
      expectOk: false,
    },
    {
      label: "multibyte UTF-8 exceeds 100 bytes despite <=100 chars",
      sample: "I didn't ring because " + "⏰".repeat(30),
      expectOk: false,
    },
  ];

  for (const tc of cases) {
    const report = validateExcuse(tc.sample);
    if (report.ok !== tc.expectOk) {
      throw new Error(
        `Self-test failed for "${tc.label}": expected ok=${tc.expectOk}, got ok=${report.ok} (${report.errors.join("; ")})`,
      );
    }
  }
}

function main(): void {
  const inspectMode = process.argv.includes("--inspect");
  const standings = runRoundRobin(SHORTLIST);

  if (standings.length === 0) {
    throw new Error("Shortlist is empty.");
  }

  const winner = standings[0];
  const winnerLine = winner.candidate.line;
  const winnerCheck = validateExcuse(winnerLine);
  if (!winnerCheck.ok) {
    throw new Error(`Winning line failed validation: ${winnerCheck.errors.join("; ")}`);
  }

  if (inspectMode) {
    runValidatorSelfTests();
    console.log("Validator self-tests: 14/14 passed.\n");
    console.log("Pairwise Round-Robin + Bradley-Terry Standings (8 original alarm-clock excuses):");
    for (let idx = 0; idx < standings.length; idx += 1) {
      const row = standings[idx];
      const pct = (row.winRate * 100).toFixed(1).padStart(5, " ");
      const btPct = (row.bradleyTerryWinRate * 100).toFixed(1).padStart(5, " ");
      const record = `${row.matchWins}-${row.matchDraws}-${row.matchLosses}`;
      console.log(
        `${String(idx + 1).padStart(2, " ")}. [${row.candidate.id.padEnd(20, " ")}] btRate=${btPct}%  rawRate=${pct}%  record=${record}  chars=${row.validation.charCount}  bytes=${row.validation.byteCount}`,
      );
      console.log(`    "${row.candidate.line}"`);
    }

    console.log(`\nHead-to-head breakdown for winner (${winner.candidate.id}):`);
    for (const opponent of standings.slice(1)) {
      const result = judgeSymmetricGame(winner.candidate, opponent.candidate);
      console.log(
        `  vs ${opponent.candidate.id.padEnd(20, " ")} share=${result.shareA.toFixed(2)}  margin=${result.margin}  criterion=${result.decisiveCriterion}`,
      );
    }

    console.log(
      `\nSelected entry (${winnerCheck.charCount} chars, ${winnerCheck.byteCount} bytes):\n${winnerLine}`,
    );
    return;
  }

  const envOutDir = process.env.MAKEFUN_OUTPUT_DIR?.trim();
  const outputDir = envOutDir && envOutDir.length > 0 ? envOutDir : "/output";
  mkdirSync(outputDir, { recursive: true });

  const outputPath = join(outputDir, "entry.txt");
  writeFileSync(outputPath, winnerLine, { encoding: "utf8" });

  const readBack = readFileSync(outputPath, { encoding: "utf8" });
  if (readBack !== winnerLine) {
    throw new Error("Read-back verification failed: output content mismatch.");
  }
  const readBackCheck = validateExcuse(readBack);
  if (!readBackCheck.ok) {
    throw new Error(`Read-back failed gate validation: ${readBackCheck.errors.join("; ")}`);
  }
}

main();
