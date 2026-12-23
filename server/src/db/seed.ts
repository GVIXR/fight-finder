/**
 * Development seed: sample fighters, communities and events around Jakarta & Bandung.
 * Usage: npm run seed -w server   (writes ./fight-finder.db unless FIGHT_FINDER_DB is set)
 */
import { config } from '../config.js';
import { openDb, migrate } from './client.js';
import { hashPassword } from '../auth/passwords.js';

if (process.env.NODE_ENV === 'production' && process.env.SEED_DEMO !== '1') {
  console.error('Refusing to seed demo accounts in production. Set SEED_DEMO=1 only for disposable demo data.');
  process.exit(1);
}

const db = openDb(config.dbPath);
migrate(db);

const users: Array<{
  nickname: string;
  email: string;
  birth: string;
  city: string;
  region: string;
  country: string;
  lat: number;
  lng: number;
  bio: string;
  profile: {
    primary: string;
    disciplines: string[];
    skill: string;
    years: number;
    weightKg: number | null;
    heightCm: number | null;
    styles: string[];
    training: string[];
    availability: Array<{ day: number; from: string; to: string }>;
  };
}> = [
  {
    nickname: 'bangkotan', email: 'bagas@example.com', birth: '1996-03-11', city: 'Jakarta Selatan',
    region: 'DKI Jakarta', country: 'Indonesia', lat: -6.26, lng: 106.81,
    bio: 'Muay thai nakal. Looking for clinch and light sparring partners.',
    profile: { primary: 'Muay Thai', disciplines: ['Muay Thai', 'Boxing'], skill: 'advanced', years: 7, weightKg: 70, heightCm: 174, styles: ['counter', 'clinch'], training: ['sparring', 'padwork', 'conditioning'], availability: [{ day: 2, from: '18:00', to: '21:00' }, { day: 4, from: '18:00', to: '21:00' }, { day: 6, from: '08:00', to: '11:00' }] },
  },
  {
    nickname: 'si_jago_bjj', email: 'jago@example.com', birth: '1994-08-02', city: 'Jakarta Pusat',
    region: 'DKI Jakarta', country: 'Indonesia', lat: -6.19, lng: 106.82,
    bio: 'BJJ blue belt, rolling light-to-medium. Open mat enthusiast.',
    profile: { primary: 'Brazilian Jiu-Jitsu', disciplines: ['Brazilian Jiu-Jitsu', 'Judo'], skill: 'intermediate', years: 4, weightKg: 78, heightCm: 178, styles: ['guard'], training: ['sparring', 'drilling'], availability: [{ day: 1, from: '19:00', to: '22:00' }, { day: 3, from: '19:00', to: '22:00' }] },
  },
  {
    nickname: 'kae_gymrat', email: 'kae@example.com', birth: '1999-01-20', city: 'Bandung',
    region: 'Jawa Barat', country: 'Indonesia', lat: -6.91, lng: 107.61,
    bio: 'Boxing + kickboxing. Point sparring only for now.',
    profile: { primary: 'Boxing', disciplines: ['Boxing', 'Kickboxing'], skill: 'intermediate', years: 3, weightKg: 63, heightCm: 168, styles: ['out-boxer'], training: ['sparring', 'padwork'], availability: [{ day: 2, from: '17:00', to: '20:00' }, { day: 5, from: '17:00', to: '20:00' }] },
  },
  {
    nickname: 'paksilat', email: 'sari@example.com', birth: '1992-11-05', city: 'Jakarta Timur',
    region: 'DKI Jakarta', country: 'Indonesia', lat: -6.29, lng: 106.89,
    bio: 'Pencak silat trainer. Traditional and competitive formats.',
    profile: { primary: 'Pencak Silat', disciplines: ['Pencak Silat', 'Kickboxing'], skill: 'pro', years: 15, weightKg: 72, heightCm: 172, styles: ['aggressive'], training: ['sparring', 'drilling', 'competition'], availability: [{ day: 6, from: '09:00', to: '12:00' }, { day: 7, from: '09:00', to: '12:00' }] },
  },
  {
    nickname: 'wingchun_wid', email: 'wid@example.com', birth: '1997-06-17', city: 'Tangerang',
    region: 'Banten', country: 'Indonesia', lat: -6.18, lng: 106.63,
    bio: 'Wing chun + sanda crossover. Chi sau anyone?',
    profile: { primary: 'Wing Chun', disciplines: ['Wing Chun', 'Sanda'], skill: 'advanced', years: 6, weightKg: 66, heightCm: 170, styles: ['technical'], training: ['drilling', 'sparring'], availability: [{ day: 3, from: '20:00', to: '22:30' }] },
  },
  {
    nickname: 'kelassiswa', email: 'kel@example.com', birth: '2000-02-29', city: 'Depok',
    region: 'Jawa Barat', country: 'Indonesia', lat: -6.4, lng: 106.83,
    bio: 'Karate kyokushin beginner. Building up conditioning.',
    profile: { primary: 'Karate', disciplines: ['Karate'], skill: 'beginner', years: 1, weightKg: 60, heightCm: 165, styles: [], training: ['drilling', 'conditioning'], availability: [{ day: 1, from: '18:00', to: '20:00' }, { day: 4, from: '18:00', to: '20:00' }] },
  },
  {
    nickname: 'mma_rudi', email: 'rudi@example.com', birth: '1995-05-09', city: 'Bekasi',
    region: 'Jawa Barat', country: 'Indonesia', lat: -6.24, lng: 107.0,
    bio: 'MMA amateur, wrestling base. Looking for grapplers 70-80kg.',
    profile: { primary: 'MMA', disciplines: ['MMA', 'Wrestling', 'Brazilian Jiu-Jitsu'], skill: 'intermediate', years: 5, weightKg: 77, heightCm: 180, styles: ['pressure'], training: ['sparring', 'drilling', 'competition'], availability: [{ day: 2, from: '19:00', to: '22:00' }, { day: 5, from: '19:00', to: '22:00' }] },
  },
  {
    nickname: 'taekwon_nia', email: 'nia@example.com', birth: '1998-09-23', city: 'Jakarta Barat',
    region: 'DKI Jakarta', country: 'Indonesia', lat: -6.16, lng: 106.74,
    bio: 'Taekwondo black belt, point sparring and poomsae.',
    profile: { primary: 'Taekwondo', disciplines: ['Taekwondo'], skill: 'advanced', years: 9, weightKg: 57, heightCm: 163, styles: ['counter'], training: ['sparring', 'competition'], availability: [{ day: 3, from: '17:00', to: '19:30' }, { day: 6, from: '10:00', to: '12:00' }] },
  },
];

const passwordHash = hashPassword('password123');
const ids: number[] = [];
for (const u of users) {
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(u.email) as { id: number } | undefined;
  if (existing) {
    ids.push(existing.id);
    continue;
  }
  const info = db
    .prepare(
      `INSERT INTO users (email, password_hash, nickname, bio, city, region, country, lat, lng, birth_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(u.email, passwordHash, u.nickname, u.bio, u.city, u.region, u.country, u.lat, u.lng, u.birth) as {
    lastInsertRowid: number | bigint;
  };
  const id = Number(info.lastInsertRowid);
  ids.push(id);
  const p = u.profile;
  db.prepare(
    `INSERT INTO fighter_profiles (
       user_id, primary_discipline, disciplines, skill_level, experience_years,
       weight_kg, height_cm, preferred_styles, training_types, availability
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id, p.primary, JSON.stringify(p.disciplines), p.skill, p.years, p.weightKg, p.heightCm,
    JSON.stringify(p.styles), JSON.stringify(p.training), JSON.stringify(p.availability),
  );
}
console.log(`Seeded ${ids.length} users (all password: password123).`);

// Community
const existingCommunity = db.prepare('SELECT id FROM communities WHERE slug = ?').get('jakarta-striking-club') as
  | { id: number }
  | undefined;
let communityId = existingCommunity?.id;
if (!communityId) {
  const info = db
    .prepare(
      `INSERT INTO communities (slug, name, description, city, region, country, disciplines, owner_id)
       VALUES ('jakarta-striking-club', 'Jakarta Striking Club', 'Weekly meetups for striking arts: muay thai, boxing, kickboxing and silat. All levels welcome.', 'Jakarta', 'DKI Jakarta', 'Indonesia', ?, ?)`,
    )
    .run(JSON.stringify(['Muay Thai', 'Boxing', 'Kickboxing', 'Pencak Silat']), ids[0]!) as {
    lastInsertRowid: number | bigint;
  };
  communityId = Number(info.lastInsertRowid);
  for (const id of ids.slice(0, 5)) {
    db.prepare(`INSERT INTO community_members (community_id, user_id, role) VALUES (?, ?, 'member')`).run(communityId, id);
  }
  db.prepare(
    `INSERT INTO forum_threads (community_id, author_id, title, body) VALUES (?, ?, 'Sunday open mat — who is in?', 'We have the dojo booked 9-12 this Sunday. Light sparring rounds, bring your own gear.')`,
  ).run(communityId, ids[0]!);
}
console.log('Community seeded.');

// Events
const hasEvent = db.prepare('SELECT 1 AS x FROM events WHERE title = ?').get('Jakarta Beginner Smoker — Boxing');
if (!hasEvent) {
  db.prepare(
    `INSERT INTO events (
       organizer_id, title, description, discipline, format, ruleset, venue_name,
       city, region, country, starts_at, capacity, safety_requirements
     ) VALUES (?, 'Jakarta Beginner Smoker — Boxing', 'Friendly three-round boxing smoker for beginners. Headgear and 16oz gloves mandatory, referee supervision at all times.', 'Boxing', 'smoker', '3x2min, light contact, standing 8 count', 'Gelora Bungs Karno Box Gym', 'Jakarta Pusat', 'DKI Jakarta', 'Indonesia', ?, 24, ?)`,
  ).run(
    ids[2]!,
    new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString(),
    JSON.stringify(['Headgear', '16oz gloves', 'Mouthguard', 'Groin guard']),
  );
  db.prepare(
    `INSERT INTO events (
       organizer_id, title, description, discipline, format, ruleset, venue_name,
       city, region, country, starts_at, capacity, safety_requirements
     ) VALUES (?, 'BJJ Open Mat Bandung', 'No-gi open mat for all academies. Light and medium rolls, tap early tap often.', 'Brazilian Jiu-Jitsu', 'open-mat', 'Gi and no-gi, 6min rounds', 'Cihampelas Sports Hall', 'Bandung', 'Jawa Barat', 'Indonesia', ?, 40, ?)`,
  ).run(
    ids[1]!,
    new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
    JSON.stringify(['Trimmed nails', 'No leg locks below blue belt', 'Clean gi / rashguard']),
  );
}
console.log('Events seeded. Done.');