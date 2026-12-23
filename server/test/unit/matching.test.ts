import { describe, expect, it } from 'vitest';
import { scoreMatch, rankCandidates, type MatchProfileInput } from '../../src/lib/matching.js';
import { weightClassFor, weightCompatibility } from '../../src/lib/weight-class.js';

function profile(over: Partial<MatchProfileInput> & { primaryDiscipline: string; skillLevel: MatchProfileInput['skillLevel'] }): MatchProfileInput {
  return {
    disciplines: [over.primaryDiscipline],
    weightKg: 70,
    preferredStyles: [],
    availability: [{ day: 1, from: '18:00', to: '21:00' }],
    lat: null,
    lng: null,
    ...over,
  };
}

describe('matching engine', () => {
  it('gives a high score to very compatible fighters', () => {
    const a = profile({ primaryDiscipline: 'Boxing', skillLevel: 'intermediate', weightKg: 70, lat: -6.2, lng: 106.8 });
    const b = profile({ primaryDiscipline: 'Boxing', skillLevel: 'intermediate', weightKg: 71, lat: -6.21, lng: 106.81 });
    const score = scoreMatch(a, b);
    expect(score.total).toBeGreaterThanOrEqual(80);
    expect(score.flags).toEqual([]);
  });

  it('flags a large weight gap and caps the weight component', () => {
    const a = profile({ primaryDiscipline: 'Boxing', skillLevel: 'intermediate', weightKg: 60 });
    const b = profile({ primaryDiscipline: 'Boxing', skillLevel: 'intermediate', weightKg: 90 });
    const score = scoreMatch(a, b);
    expect(score.flags).toContain('weight-gap');
    expect(score.breakdown.weight).toBeLessThan(0.5);
    expect(score.total).toBeLessThan(95);
  });

  it('flags skills-gap for large experience differences', () => {
    const a = profile({ primaryDiscipline: 'Boxing', skillLevel: 'beginner', weightKg: 70 });
    const b = profile({ primaryDiscipline: 'Boxing', skillLevel: 'pro', weightKg: 70 });
    expect(scoreMatch(a, b).flags).toContain('skill-gap');
  });

  it('flags no schedule overlap when availability is disjoint', () => {
    const a = profile({ primaryDiscipline: 'Boxing', skillLevel: 'intermediate', availability: [{ day: 1, from: '18:00', to: '21:00' }] });
    const b = profile({ primaryDiscipline: 'Boxing', skillLevel: 'intermediate', availability: [{ day: 5, from: '18:00', to: '21:00' }] });
    expect(scoreMatch(a, b).flags).toContain('no-schedule-overlap');
  });

  it('flags far-away for distant fighters and hides distance bands exposure in breakdown', () => {
    const a = profile({ primaryDiscipline: 'Boxing', skillLevel: 'intermediate', lat: -6.2, lng: 106.8 });
    const b = profile({ primaryDiscipline: 'Boxing', skillLevel: 'intermediate', lat: -33.8, lng: 151.2 });
    const score = scoreMatch(a, b);
    expect(score.flags).toContain('far-away');
    expect(score.breakdown.distance).toBeCloseTo(0, 5);
    expect(score.distanceKm).toBeDefined();
  });

  it('ranks candidates by score, best first', () => {
    const viewer = profile({ primaryDiscipline: 'Boxing', skillLevel: 'intermediate', weightKg: 70 });
    const great = profile({ primaryDiscipline: 'Boxing', skillLevel: 'intermediate', weightKg: 71 });
    const poor = profile({ primaryDiscipline: 'Taekwondo', skillLevel: 'beginner', weightKg: 90 });
    const ranked = rankCandidates(viewer, [poor, great]);
    expect(ranked[0]?.profile.primaryDiscipline).toBe('Boxing');
    expect(ranked[0]?.score.total).toBeGreaterThanOrEqual(ranked[1]?.score.total ?? 0);
  });
});

describe('weight classes', () => {
  it('maps kg to the correct class boundaries', () => {
    expect(weightClassFor(70.3).name).toBe('Lightweight');
    expect(weightClassFor(70.4).name).toBe('Welterweight');
    expect(weightClassFor(61.2).name).toBe('Bantamweight');
    expect(weightClassFor(61.3).name).toBe('Featherweight');
  });

  it('classifies compatibility same/adjacent/far', () => {
    expect(weightCompatibility(70, 70.2)).toBe('same'); // same class
    expect(weightCompatibility(70, 75)).toBe('adjacent'); // Lightweight vs Welterweight
    expect(weightCompatibility(60, 90)).toBe('far');
  });
});