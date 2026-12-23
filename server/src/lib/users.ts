import type { DatabaseSync } from 'node:sqlite';
import { parseJson } from '../db/client.js';
import { HttpError } from './http.js';
import type { AvailabilitySlot, MatchProfileInput, SkillLevel } from './matching.js';
import { weightClassFor } from './weight-class.js';

export interface UserRow {
  id: number;
  email: string;
  password_hash: string;
  nickname: string;
  bio: string;
  city: string;
  region: string;
  country: string;
  lat: number | null;
  lng: number | null;
  birth_date: string;
  is_organizer: number;
  created_at: string;
}

export interface ProfileRow {
  user_id: number;
  primary_discipline: string;
  disciplines: string;
  skill_level: string;
  experience_years: number;
  weight_kg: number | null;
  height_cm: number | null;
  preferred_styles: string;
  training_types: string;
  availability: string;
  looking_for_sparring: number;
  about_safety: string;
}

const YEAR_MS = 365.2425 * 24 * 60 * 60 * 1000;

export function ageFrom(birthDate: string): number {
  const b = Date.parse(birthDate);
  if (Number.isNaN(b)) throw new HttpError(400, 'Invalid birth date.');
  return Math.floor((Date.now() - b) / YEAR_MS);
}

export function getUser(db: DatabaseSync, id: number): UserRow | undefined {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  return row ? (row as unknown as UserRow) : undefined;
}

export function requireUser(db: DatabaseSync, id: number): UserRow {
  const user = getUser(db, id);
  if (!user) throw new HttpError(404, 'User not found.');
  const susp = db.prepare('SELECT suspended_until FROM users WHERE id = ?').get(id) as
    | { suspended_until: string | null }
    | undefined;
  if (susp?.suspended_until && Date.parse(susp.suspended_until) > Date.now()) {
    throw new HttpError(403, 'Account suspended.');
  }
  return user;
}

export function getProfile(db: DatabaseSync, userId: number): ProfileRow | undefined {
  const row = db.prepare('SELECT * FROM fighter_profiles WHERE user_id = ?').get(userId);
  return row ? (row as unknown as ProfileRow) : undefined;
}

export function assertAdult(user: UserRow, minAgeYears: number): void {
  if (ageFrom(user.birth_date) < minAgeYears) {
    throw new HttpError(403, 'Contact-sport features require users to be at least 18 years old.');
  }
}

export function isBlocked(db: DatabaseSync, aId: number, bId: number): boolean {
  const row = db
    .prepare('SELECT 1 AS x FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)')
    .get(aId, bId, bId, aId);
  return Boolean(row);
}

export function profileToMatchInput(p: ProfileRow): MatchProfileInput & { userId: number } {
  return {
    userId: p.user_id,
    primaryDiscipline: p.primary_discipline,
    disciplines: parseJson<string[]>(p.disciplines, []),
    skillLevel: p.skill_level as SkillLevel,
    weightKg: p.weight_kg,
    preferredStyles: parseJson<string[]>(p.preferred_styles, []),
    availability: parseJson<AvailabilitySlot[]>(p.availability, []),
    lat: null,
    lng: null,
  };
}

/** Public fighter card — never includes email, birth date or exact coordinates. */
export interface PublicFighter {
  id: number;
  nickname: string;
  bio: string;
  city: string;
  region: string;
  country: string;
  isOrganizer: boolean;
  joinedAt: string;
  fighter: {
    primaryDiscipline: string;
    disciplines: string[];
    skillLevel: SkillLevel | string;
    experienceYears: number;
    weightKg: number | null;
    weightClass: string | null;
    heightCm: number | null;
    preferredStyles: string[];
    trainingTypes: string[];
    availability: AvailabilitySlot[];
    lookingForSparring: boolean;
    aboutSafety: string;
  } | null;
}

export function publicFighter(db: DatabaseSync, userId: number): PublicFighter {
  const user = requireUser(db, userId);
  const profile = getProfile(db, userId);
  return {
    id: user.id,
    nickname: user.nickname,
    bio: user.bio,
    city: user.city,
    region: user.region,
    country: user.country,
    isOrganizer: user.is_organizer === 1,
    joinedAt: user.created_at,
    fighter: profile
      ? {
          primaryDiscipline: profile.primary_discipline,
          disciplines: parseJson<string[]>(profile.disciplines, []),
          skillLevel: profile.skill_level,
          experienceYears: profile.experience_years,
          weightKg: profile.weight_kg,
          weightClass: profile.weight_kg ? weightClassFor(profile.weight_kg).name : null,
          heightCm: profile.height_cm,
          preferredStyles: parseJson<string[]>(profile.preferred_styles, []),
          trainingTypes: parseJson<string[]>(profile.training_types, []),
          availability: parseJson<AvailabilitySlot[]>(profile.availability, []),
          lookingForSparring: profile.looking_for_sparring === 1,
          aboutSafety: profile.about_safety,
        }
      : null,
  };
}