const LINE = 7, LEAST = 1;
const ANONYMOUS = { points: 3, text: "It doesn't say what it is or who made it" };
const PACKED_OPENLY = -3;
const STEPS = [
  { points: 2, kind: "write", title: /^Copied itself/, text: "It copied itself to another folder" },
  { points: 2, kind: "startup", title: /^Set itself to start/, text: "It set itself to start with Windows" },
];
const sureness = (score) => { const p = Math.min(Math.max(score, 1e-6), 1 - 1e-6); return Math.log(p / (1 - p)); };

export function weigh(opinion, run) {
  if (!opinion?.looks || opinion.second == null) return null;
  const { anonymous, packedOpenly } = opinion.looks, sure = sureness(opinion.score) + sureness(opinion.second);
  const seen = STEPS.filter((step) => run?.events?.some((e) => e.kind === step.kind && step.title.test(e.title)));
  const reasons = [...(anonymous ? [ANONYMOUS] : []), ...seen];
  const total = reasons.reduce((sum, { points }) => sum + points, sure + (packedOpenly ? PACKED_OPENLY : 0));
  return sure >= LEAST && reasons.length && total >= LINE ? reasons.map(({ text }) => text) : null;
}
