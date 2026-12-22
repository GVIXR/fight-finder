/**
 * Adult weight classes (unified, kg upper bounds), inspired by official
 * MMA/boxing commissions. Used for safe partner matching.
 */

export interface WeightClass {
  name: string;
  max: number;
}

export const WEIGHT_CLASSES: readonly WeightClass[] = [
  { name: 'Flyweight', max: 56.7 },
  { name: 'Bantamweight', max: 61.2 },
  { name: 'Featherweight', max: 65.8 },
  { name: 'Lightweight', max: 70.3 },
  { name: 'Welterweight', max: 77.1 },
  { name: 'Middleweight', max: 83.9 },
  { name: 'Light Heavyweight', max: 92.9 },
  { name: 'Heavyweight', max: 120.4 },
  { name: 'Super Heavyweight', max: Number.POSITIVE_INFINITY },
] as const;

export function weightClassFor(kg: number): WeightClass {
  if (kg <= 0) throw new Error('weight must be positive');
  for (const c of WEIGHT_CLASSES) if (kg <= c.max) return c;
  return WEIGHT_CLASSES[WEIGHT_CLASSES.length - 1]!;
}

export function weightClassRank(kg: number): number {
  return WEIGHT_CLASSES.indexOf(weightClassFor(kg));
}

export type WeightCompatibility = 'same' | 'adjacent' | 'far';

/**
 * How safe/compatible two weights are for sparring.
 * Adjacent classes are fine; a >20% gap between the fighters is not,
 * regardless of class boundaries.
 */
export function weightCompatibility(aKg?: number | null, bKg?: number | null): WeightCompatibility {
  if (aKg == null || bKg == null || aKg <= 0 || bKg <= 0) return 'same'; // unknown -> neutral
  const heavier = Math.max(aKg, bKg);
  const diffPct = Math.abs(aKg - bKg) / heavier;
  if (diffPct > 0.2) return 'far';
  const rankA = weightClassRank(aKg);
  const rankB = weightClassRank(bKg);
  const dist = Math.abs(rankA - rankB);
  if (dist === 0) return 'same';
  if (dist === 1) return 'adjacent';
  return 'far';
}