import { haversineKm } from './geo.js';
import { weightCompatibility } from './weight-class.js';

/**
 * Fight Finder matching engine — pure functions only, fully unit-testable.
 * Scores how compatible two fighters are for supervised sparring.
 */

export const SKILL_LEVELS = ['beginner', 'intermediate', 'advanced', 'pro'] as const;
export type SkillLevel = (typeof SKILL_LEVELS)[number];

/** day: 1 (Mon) .. 7 (Sun), times are local HH:MM 24h. */
export interface AvailabilitySlot {
  day: number;
  from: string;
  to: string;
}

export interface MatchProfileInput {
  primaryDiscipline: string;
  disciplines: string[];
  skillLevel: SkillLevel;
  weightKg?: number | null;
  preferredStyles: string[];
  availability: AvailabilitySlot[];
  lat?: number | null;
  lng?: number | null;
}

export type MatchFlag = 'skill-gap' | 'weight-gap' | 'far-away' | 'no-schedule-overlap';

export interface MatchScore {
  /** 0..100 */
  total: number;
  breakdown: {
    discipline: number;
    skill: number;
    weight: number;
    availability: number;
    distance: number;
  };
  distanceKm?: number;
  flags: MatchFlag[];
}

const norm = (s: string) => s.trim().toLowerCase();

function disciplineScore(a: MatchProfileInput, b: MatchProfileInput): number {
  const setA = new Set(a.disciplines.map(norm));
  const setB = new Set(b.disciplines.map(norm));
  const union = new Set([...setA, ...setB]);
  let intersection = 0;
  for (const d of setA) if (setB.has(d)) intersection++;
  if (union.size === 0) return 0;
  const jaccard = intersection / union.size;
  const primaryMatch = norm(a.primaryDiscipline) === norm(b.primaryDiscipline) ? 1 : 0;
  return Math.min(1, jaccard * 0.7 + primaryMatch * 0.3);
}

function skillScore(a: MatchProfileInput, b: MatchProfileInput): number {
  const ia = SKILL_LEVELS.indexOf(a.skillLevel);
  const ib = SKILL_LEVELS.indexOf(b.skillLevel);
  if (ia < 0 || ib < 0) return 0;
  const gap = Math.abs(ia - ib);
  if (gap === 0) return 1;
  if (gap === 1) return 0.7;
  if (gap === 2) return 0.35;
  return 0.1;
}

function weightScore(a: MatchProfileInput, b: MatchProfileInput): number {
  const compat = weightCompatibility(a.weightKg, b.weightKg);
  if (compat === 'same') return 1;
  if (compat === 'adjacent') return 0.7;
  // 'far' can only happen with known weights
  return 0.3;
}

const toMinutes = (t: string): number => {
  const [h, m] = t.split(':');
  return Number(h ?? 0) * 60 + Number(m ?? 0);
};

function availabilityScore(a: MatchProfileInput, b: MatchProfileInput): number {
  const total = (slots: AvailabilitySlot[]) => slots.reduce((acc, s) => acc + Math.max(0, toMinutes(s.to) - toMinutes(s.from)), 0);
  const totalA = total(a.availability);
  const totalB = total(b.availability);
  if (totalA === 0 || totalB === 0) return 0.4; // unknown schedules -> neutral-ish
  let overlap = 0;
  for (const sa of a.availability) {
    for (const sb of b.availability) {
      if (sa.day !== sb.day) continue;
      const start = Math.max(toMinutes(sa.from), toMinutes(sb.from));
      const end = Math.min(toMinutes(sa.to), toMinutes(sb.to));
      overlap += Math.max(0, end - start);
    }
  }
  return Math.min(1, (2 * overlap) / (totalA + totalB));
}

function distanceScore(km: number): number {
  if (km <= 5) return 1;
  if (km >= 100) return 0;
  return Math.max(0, 1 - (km - 5) / 95);
}

export function scoreMatch(a: MatchProfileInput, b: MatchProfileInput): MatchScore {
  const flags: MatchFlag[] = [];

  const sDiscipline = disciplineScore(a, b);
  const sSkill = skillScore(a, b);
  const sWeight = weightScore(a, b);
  const sAvailability = availabilityScore(a, b);

  let distanceKm: number | undefined;
  let sDistance = 0.5;
  if (a.lat != null && a.lng != null && b.lat != null && b.lng != null) {
    distanceKm = haversineKm(a.lat, a.lng, b.lat, b.lng);
    sDistance = distanceScore(distanceKm);
  }

  const ia = SKILL_LEVELS.indexOf(a.skillLevel);
  const ib = SKILL_LEVELS.indexOf(b.skillLevel);
  if (ia >= 0 && ib >= 0 && Math.abs(ia - ib) >= 2) flags.push('skill-gap');
  if (weightCompatibility(a.weightKg, b.weightKg) === 'far') flags.push('weight-gap');
  if (sAvailability === 0) flags.push('no-schedule-overlap');
  if (distanceKm != null && distanceKm > 50) flags.push('far-away');

  const total = Math.round(
    100 *
      (sDiscipline * 0.35 +
        sSkill * 0.25 +
        sWeight * 0.2 +
        sDistance * 0.12 +
        sAvailability * 0.08),
  );

  return {
    total,
    breakdown: {
      discipline: Math.round(sDiscipline * 100) / 100,
      skill: Math.round(sSkill * 100) / 100,
      weight: Math.round(sWeight * 100) / 100,
      availability: Math.round(sAvailability * 100) / 100,
      distance: Math.round(sDistance * 100) / 100,
    },
    distanceKm,
    flags,
  };
}

export interface ScoredCandidate<TProfile extends MatchProfileInput> {
  profile: TProfile;
  score: MatchScore;
}

/** Rank a list of candidate profiles against a viewer. */
export function rankCandidates<TProfile extends MatchProfileInput>(
  viewer: MatchProfileInput,
  candidates: readonly TProfile[],
): ScoredCandidate<TProfile>[] {
  return candidates
    .map((profile) => ({ profile, score: scoreMatch(viewer, profile) }))
    .sort((x, y) => y.score.total - x.score.total);
}