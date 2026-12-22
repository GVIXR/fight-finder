import { describe, expect, it } from 'vitest';
import {
  availabilitySchema,
  profileSchema,
  sparringRequestSchema,
  userPatchSchema,
} from './schemas.js';

describe('sparringRequestSchema', () => {
  it('requires explicit safety acknowledgement', () => {
    const base = { addresseeId: 2, message: 'hi', ruleset: 'light-contact', venueType: 'gym', gearRequired: ['waistboard'], safetyAck: false };
    expect(sparringRequestSchema.safeParse(base).success).toBe(false);
    expect(sparringRequestSchema.safeParse({ ...base, safetyAck: true }).success).toBe(true);
  });

  it('rejects unknown ruleset/venue and self-message traps', () => {
    expect(sparringRequestSchema.safeParse({ addresseeId: 2, safetyAck: true, ruleset: 'knockout' }).success).toBe(false);
    expect(sparringRequestSchema.safeParse({ addresseeId: 2, safetyAck: true, venueType: 'moon' }).success).toBe(false);
    expect(sparringRequestSchema.safeParse({ addresseeId: -1, safetyAck: true }).success).toBe(false);
  });

  it('caps gear list length', () => {
    const gear = Array.from({ length: 11 }, (_, i) => `g${i}`);
    expect(sparringRequestSchema.safeParse({ addresseeId: 2, safetyAck: true, gearRequired: gear }).success).toBe(false);
  });
});

describe('profileSchema', () => {
  const base = {
    primaryDiscipline: 'boxing',
    skillLevel: 'intermediate',
    experienceYears: 2,
    trainingTypes: ['sparring'],
  };

  it('accepts a valid profile', () => {
    expect(profileSchema.safeParse(base).success).toBe(true);
  });

  it('rejects unknown training types (UI must use the enum)', () => {
    expect(profileSchema.safeParse({ ...base, trainingTypes: ['bag'] }).success).toBe(false);
  });

  it('rejects empty discipline and bad skill level', () => {
    expect(profileSchema.safeParse({ ...base, primaryDiscipline: 'x' }).success).toBe(false);
    expect(profileSchema.safeParse({ ...base, skillLevel: 'legend' }).success).toBe(false);
  });

  it('clamps/handles nulls for weight and height', () => {
    expect(profileSchema.safeParse({ ...base, weightKg: null, heightCm: null }).success).toBe(true);
    expect(profileSchema.safeParse({ ...base, weightKg: 999 }).success).toBe(false);
    expect(profileSchema.safeParse({ ...base, heightCm: 50 }).success).toBe(false);
  });

  it('rejects too many availability slots', () => {
    const slots = Array.from({ length: 29 }, (_, i) => ({ day: (i % 7) + 1, from: '18:00', to: '19:00' }));
    expect(profileSchema.safeParse({ ...base, availability: slots }).success).toBe(false);
  });
});

describe('availabilitySchema', () => {
  it('requires day 1-7 and time format', () => {
    expect(availabilitySchema.safeParse({ day: 0, from: '18:00', to: '19:00' }).success).toBe(false);
    expect(availabilitySchema.safeParse({ day: 8, from: '18:00', to: '19:00' }).success).toBe(false);
    expect(availabilitySchema.safeParse({ day: 1, from: '9am', to: '19:00' }).success).toBe(false);
    expect(availabilitySchema.safeParse({ day: 1, from: '18:00', to: '25:00' }).success).toBe(false);
  });
});

describe('userPatchSchema', () => {
  it('validates nickname charset/length and coarse coordinates', () => {
    expect(userPatchSchema.safeParse({ nickname: 'ab' }).success).toBe(false);
    expect(userPatchSchema.safeParse({ nickname: 'ok name' }).success).toBe(false);
    expect(userPatchSchema.safeParse({ nickname: 'good_nick-1' }).success).toBe(true);
    expect(userPatchSchema.safeParse({ lat: 999 }).success).toBe(false);
    expect(userPatchSchema.safeParse({ lng: -999 }).success).toBe(false);
  });
});