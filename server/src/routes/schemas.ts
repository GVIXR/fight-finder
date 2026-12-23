import { z } from 'zod';

/** Shared zod schemas for request validation. All bounds are enforced server-side. */

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(10, 'Password must be at least 10 characters.').max(128),
  nickname: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{3,24}$/, 'Nickname must be 3-24 chars (letters, numbers, _ or -).'),
  birthDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Birth date must be YYYY-MM-DD.'),
});

export const deleteAccountSchema = z.object({
  password: z.string().min(10),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(20),
  password: z.string().min(10),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(128),
});

export const refreshSchema = z.object({
  userId: z.number().int().positive(),
  refreshToken: z.string().min(20).max(200),
});

export const skillLevelSchema = z.enum(['beginner', 'intermediate', 'advanced', 'pro']);

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be HH:MM.');

export const availabilitySchema = z.object({
  day: z.number().int().min(1).max(7),
  from: timeSchema,
  to: timeSchema,
});

export const profileSchema = z.object({
  primaryDiscipline: z.string().trim().min(2).max(40),
  disciplines: z.array(z.string().trim().min(2).max(40)).max(8).default([]),
  skillLevel: skillLevelSchema,
  experienceYears: z.number().int().min(0).max(80),
  weightKg: z.number().positive().max(300).nullable().optional(),
  heightCm: z.number().int().min(100).max(250).nullable().optional(),
  preferredStyles: z.array(z.string().trim().min(2).max(40)).max(6).default([]),
  trainingTypes: z
    .array(z.enum(['sparring', 'drilling', 'padwork', 'conditioning', 'competition']))
    .max(5)
    .default([]),
  availability: z.array(availabilitySchema).max(28).default([]),
  lookingForSparring: z.boolean().default(true),
  aboutSafety: z.string().max(500).default(''),
});

export const userPatchSchema = z.object({
  nickname: z.string().trim().regex(/^[a-zA-Z0-9_-]{3,24}$/).optional(),
  bio: z.string().max(500).optional(),
  city: z.string().trim().max(60).optional(),
  region: z.string().trim().max(60).optional(),
  country: z.string().trim().max(60).optional(),
  /** Coarse location only; the API rounds coordinates before storing them. */
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
});

export const RULESETS = ['light-contact', 'point-sparring', 'grappling', 'full-contact'] as const;
export const VENUE_TYPES = ['gym', 'dojo', 'ring', 'mat-room', 'open-space'] as const;

export const sparringRequestSchema = z.object({
  addresseeId: z.number().int().positive(),
  message: z.string().max(500).default(''),
  ruleset: z.enum(RULESETS).default('light-contact'),
  venueType: z.enum(VENUE_TYPES).default('gym'),
  gearRequired: z.array(z.string().trim().min(2).max(40)).max(10).default([]),
  /** The requester must explicitly acknowledge the safety agreement. */
  safetyAck: z.literal(true, { message: 'You must acknowledge the sparring safety agreement.' }),
});

export const communitySchema = z.object({
  name: z.string().trim().min(3).max(60),
  description: z.string().max(1000).default(''),
  city: z.string().trim().max(60).default(''),
  region: z.string().trim().max(60).default(''),
  country: z.string().trim().max(60).default(''),
  disciplines: z.array(z.string().trim().min(2).max(40)).max(6).default([]),
});

export const threadSchema = z.object({
  title: z.string().trim().min(3).max(120),
  body: z.string().max(5000).default(''),
});

export const postSchema = z.object({
  body: z.string().trim().min(1).max(2000),
});

export const EVENT_FORMATS = ['tournament', 'smoker', 'open-mat', 'seminar', 'exhibition'] as const;

export const eventSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().max(3000).default(''),
  discipline: z.string().trim().min(2).max(40),
  format: z.enum(EVENT_FORMATS),
  ruleset: z.string().trim().max(200).default(''),
  venueName: z.string().trim().max(120).default(''),
  city: z.string().trim().max(60),
  region: z.string().trim().max(60).default(''),
  country: z.string().trim().max(60).default(''),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }).optional(),
  capacity: z.number().int().min(1).max(1000).default(50),
  safetyRequirements: z.array(z.string().trim().min(2).max(80)).max(10).default([]),
});

export const registrationSchema = z.object({
  weightKg: z.number().positive().max(300).optional(),
});

export const messageSchema = z.object({
  recipientId: z.number().int().positive(),
  body: z.string().trim().min(1).max(2000),
});

export const reportSchema = z.object({
  targetKind: z.enum(['user', 'thread', 'post', 'event', 'message']),
  targetId: z.number().int().positive(),
  reason: z.enum(['harassment', 'spam', 'fake-profile', 'unsafe-behavior', 'other']),
  details: z.string().max(1000).default(''),
});

export const discoveryQuerySchema = z.object({
  q: z.string().trim().max(60).optional(),
  discipline: z.string().trim().max(40).optional(),
  skillLevel: skillLevelSchema.optional(),
  weightMin: z.coerce.number().positive().max(300).optional(),
  weightMax: z.coerce.number().positive().max(300).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  radiusKm: z.coerce.number().min(1).max(500).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});