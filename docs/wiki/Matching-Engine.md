# Matching Engine

> **Outdated:** this describes the previous Express + SQLite backend. The app now runs on Supabase; see
> the README and `HANDOFF.md`.

`server/src/lib/matching.ts` — pure functions, no I/O, fully unit-tested.

## Inputs (two fighter profiles)

`primaryDiscipline`, `disciplines[]`, `skillLevel` (beginner/intermediate/advanced/pro),
`experienceYears`, `weightKg`, `preferredStyles[]`, `availability[]` (`{day 1–7, from, to}`),
optional coarse `lat/lng`.

## Scoring (0–100)

| Factor | Weight | Logic |
|---|---|---|
| Discipline overlap | 35% | Shared primary/discipline; same primary scores higher than shared secondary only. |
| Skill parity | 25% | Distance between skill levels (beginner→pro ladder) and experience years; large gaps flagged `skill-gap`. |
| Weight safety | 20% | Weight-class mapping + same/adjacent/far compatibility; big relative gaps flagged `weight-gap` and capped. |
| Distance | 12% | Haversine on coarse coordinates (only when both present); 0 when unknown; far distances flagged `far-away`. |
| Schedule overlap | 8% | Overlapping `{day, from, to}` slots; none → `no-schedule-overlap`. |

Output: `total` + normalized `breakdown` + `flags[]` for explainability, plus `distanceKm`
internally (stripped from API responses — clients get bands only).

## Ranking

`rankCandidates(viewer, candidates)` sorts by score descending. The `/matching/candidates` endpoint
returns ranked candidates (looking for sparring, not self/blocked) with scores/flags; discovery
(`/fighters`) filters separately.

## Why it's explainable

Every score shows component weights and flags, so a low score can be read as "weight gap +
far-away" rather than a black box. Weights are policy constants — tune them in
`server/src/lib/matching.ts` (and update this page) rather than hard-coding in routes.

## Testing & changes

- Unit tests: `server/test/unit/matching.test.ts` (high compatibility, weight gap cap, skill gap,
  schedule disjoint, far-away, ranking) and weight-class boundaries (`weightClassFor`,
  `weightCompatibility` same/adjacent/far).
- When changing weights/flags: add/extend unit tests that assert both the score outcome and the
  flags; keep the engine pure (no DB/time/IO) so it stays testable.
- Privacy: raw distance never leaves the server in API responses; matching strips it before
  serialization.