import { Router } from 'express';
import { HttpError, parse } from '../lib/http.js';
import { publicFighter, requireUser } from '../lib/users.js';
import { notify, wrap, type Ctx } from './context.js';
import { communitySchema, postSchema, threadSchema } from './schemas.js';

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'community';
}

export function communitiesRoutes(ctx: Ctx): Router {
  const r = Router();

  /** Browse / search communities. */
  r.get(
    '/',
    wrap(async (req, res) => {
      const q = String(req.query.q ?? '').trim();
      const like = `%${q}%`;
      const communities = (
        ctx.db
          .prepare(
            `SELECT c.* FROM communities c
             WHERE (? = '' OR c.name LIKE ? OR c.description LIKE ? OR c.city LIKE ?)
             ORDER BY c.created_at DESC LIMIT 50`,
          )
          .all(q === '' ? '' : like, like, like, like) as unknown as Array<{
          id: number;
          slug: string;
          name: string;
          description: string;
          city: string;
          region: string;
          country: string;
          disciplines: string;
          owner_id: number | null;
          created_at: string;
        }>
      ).map((c) => ({
        ...c,
        disciplines: JSON.parse(c.disciplines || '[]') as string[],
        memberCount: memberCount(ctx, c.id),
      }));
      res.json({ communities });
    }),
  );

  /** Create a community (adults only). */
  r.post(
    '/',
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      const body = parse(communitySchema, req.body);
      const slug = `${slugify(body.name)}-${Math.random().toString(36).slice(2, 6)}`;
      const info = ctx.db
        .prepare(
          `INSERT INTO communities (slug, name, description, city, region, country, disciplines, owner_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          slug,
          body.name,
          body.description,
          body.city,
          body.region,
          body.country,
          JSON.stringify(body.disciplines),
          me.id,
        ) as { lastInsertRowid: number | bigint };
      const id = Number(info.lastInsertRowid);
      ctx.db
        .prepare(`INSERT INTO community_members (community_id, user_id, role) VALUES (?, ?, 'owner')`)
        .run(id, me.id);
      res.status(201).json({ community: getCommunity(ctx, id) });
    }),
  );

  /** Community detail (public). */
  r.get(
    '/:slug',
    wrap(async (req, res) => {
      const slug = String(req.params.slug);
      const row = ctx.db.prepare('SELECT id FROM communities WHERE slug = ?').get(slug) as
        | { id: number }
        | undefined;
      if (!row) {
        res.status(404).json({ error: 'not_found', message: 'Community not found.' });
        return;
      }
      const me = req.user ? req.user.id : null;
      const community = getCommunity(ctx, row.id);
      const membership = me
        ? (ctx.db
            .prepare('SELECT role FROM community_members WHERE community_id = ? AND user_id = ?')
            .get(row.id, me) as { role: string } | undefined)
        : undefined;
      res.json({ community: { ...community, yourRole: membership?.role ?? null } });
    }),
  );

  /** Join / leave. */
  r.post(
    '/:slug/join',
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      const row = ctx.db.prepare('SELECT id, owner_id FROM communities WHERE slug = ?').get(String(req.params.slug)) as
        | { id: number; owner_id: number }
        | undefined;
      if (!row) {
        res.status(404).json({ error: 'not_found', message: 'Community not found.' });
        return;
      }
      ctx.db
        .prepare(`INSERT OR IGNORE INTO community_members (community_id, user_id, role) VALUES (?, ?, 'member')`)
        .run(row.id, me.id);
      const membership = ctx.db
        .prepare('SELECT role FROM community_members WHERE community_id = ? AND user_id = ?')
        .get(row.id, me.id) as { role: string } | undefined;
      if (row.owner_id != null && row.owner_id !== me.id) {
        notify(ctx.db, row.owner_id, 'member_joined', { communityId: row.id, who: me.nickname });
      }
      res.json({ community: { ...getCommunity(ctx, row.id), yourRole: membership?.role ?? null } });
    }),
  );

  r.post(
    '/:slug/leave',
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      const row = ctx.db.prepare('SELECT id FROM communities WHERE slug = ?').get(String(req.params.slug)) as
        | { id: number }
        | undefined;
      if (!row) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      ctx.db.prepare('DELETE FROM community_members WHERE community_id = ? AND user_id = ?').run(row.id, me.id);
      res.json({ ok: true });
    }),
  );

  /** Threads. */
  r.get(
    '/:slug/threads',
    wrap(async (req, res) => {
      const slug = String(req.params.slug);
      const row = ctx.db.prepare('SELECT id FROM communities WHERE slug = ?').get(slug) as { id: number } | undefined;
      if (!row) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      const threads = (
        ctx.db
          .prepare(
            `SELECT t.*, u.nickname AS author FROM forum_threads t
             JOIN users u ON u.id = t.author_id
             WHERE t.community_id = ? ORDER BY t.created_at DESC LIMIT 50`,
          )
          .all(row.id) as unknown as Array<{
          id: number;
          title: string;
          body: string;
          author: string;
          author_id: number;
          created_at: string;
        }>
      ).map((t) => ({ ...t, postCount: postCount(ctx, t.id) }));
      res.json({ threads });
    }),
  );

  r.post(
    '/:slug/threads',
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      const body = parse(threadSchema, req.body);
      const row = ctx.db.prepare('SELECT id FROM communities WHERE slug = ?').get(String(req.params.slug)) as
        | { id: number }
        | undefined;
      if (!row) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      const member = ctx.db
        .prepare('SELECT 1 AS x FROM community_members WHERE community_id = ? AND user_id = ?')
        .get(row.id, me.id);
      if (!member) {
        res.status(403).json({ error: 'not_member', message: 'Join the community to start a discussion.' });
        return;
      }
      const info = ctx.db
        .prepare('INSERT INTO forum_threads (community_id, author_id, title, body) VALUES (?, ?, ?, ?)')
        .run(row.id, me.id, body.title, body.body) as { lastInsertRowid: number | bigint };
      res.status(201).json({ thread: { id: Number(info.lastInsertRowid), title: body.title, body: body.body } });
    }),
  );

  /** Posts in a thread (public read, members write). */
  r.get(
    '/threads/:id/posts',
    wrap(async (req, res) => {
      const id = Number(req.params.id);
      const thread = ctx.db.prepare('SELECT id, community_id, title, body FROM forum_threads WHERE id = ?').get(id) as
        | { id: number; community_id: number; title: string; body: string }
        | undefined;
      if (!thread) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      const posts = ctx.db
        .prepare(
          `SELECT p.id, p.body, p.created_at, p.author_id, u.nickname AS author
           FROM forum_posts p JOIN users u ON u.id = p.author_id
           WHERE p.thread_id = ? ORDER BY p.created_at ASC LIMIT 200`,
        )
        .all(id);
      res.json({ thread, posts });
    }),
  );

  r.post(
    '/threads/:id/posts',
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      const body = parse(postSchema, req.body);
      const thread = ctx.db.prepare('SELECT id, community_id FROM forum_threads WHERE id = ?').get(Number(req.params.id)) as
        | { id: number; community_id: number }
        | undefined;
      if (!thread) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      const member = ctx.db
        .prepare('SELECT 1 AS x FROM community_members WHERE community_id = ? AND user_id = ?')
        .get(thread.community_id, me.id);
      if (!member) {
        res.status(403).json({ error: 'not_member' });
        return;
      }
      const info = ctx.db
        .prepare('INSERT INTO forum_posts (thread_id, author_id, body) VALUES (?, ?, ?)')
        .run(thread.id, me.id, body.body) as { lastInsertRowid: number | bigint };
      res.status(201).json({ post: { id: Number(info.lastInsertRowid), body: body.body } });
    }),
  );

  /** Community moderation: owners/mods can remove posts and threads. */
  r.delete(
    '/posts/:id',
    wrap(async (req, res) => {
      const me = requireUser(ctx.db, req.user!.id);
      const post = ctx.db
        .prepare(
          `SELECT p.id AS id, p.author_id AS author_id, p.thread_id AS thread_id,
                  t.community_id AS community_id, cm.role AS role
           FROM forum_posts p
           JOIN forum_threads t ON t.id = p.thread_id
           LEFT JOIN community_members cm ON cm.community_id = t.community_id AND cm.user_id = ?
           WHERE p.id = ?`,
        )
        .get(me.id, Number(req.params.id)) as
        | { id: number; author_id: number; role: string | null }
        | undefined;
      if (!post) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      const canModerate = post.role === 'owner' || post.role === 'moderator';
      if (!canModerate && post.author_id !== me.id) {
        throw new HttpError(403, 'Only community moderators or the author can delete this post.');
      }
      ctx.db.prepare('DELETE FROM forum_posts WHERE id = ?').run(post.id);
      res.json({ ok: true });
    }),
  );

  return r;
}

function memberCount(ctx: Ctx, communityId: number): number {
  const row = ctx.db
    .prepare('SELECT COUNT(*) AS n FROM community_members WHERE community_id = ?')
    .get(communityId) as { n: number };
  return row?.n ?? 0;
}

function postCount(ctx: Ctx, threadId: number): number {
  const row = ctx.db.prepare('SELECT COUNT(*) AS n FROM forum_posts WHERE thread_id = ?').get(threadId) as {
    n: number;
  };
  return row?.n ?? 0;
}

function getCommunity(ctx: Ctx, id: number) {
  const c = ctx.db.prepare('SELECT * FROM communities WHERE id = ?').get(id) as unknown as {
    id: number;
    slug: string;
    name: string;
    description: string;
    city: string;
    region: string;
    country: string;
    disciplines: string;
    owner_id: number | null;
    created_at: string;
  };
  return {
    id: c.id,
    slug: c.slug,
    name: c.name,
    description: c.description,
    city: c.city,
    region: c.region,
    country: c.country,
    disciplines: JSON.parse(c.disciplines || '[]') as string[],
    owner: c.owner_id != null ? publicFighter(ctx.db, c.owner_id) : null,
    memberCount: memberCount(ctx, c.id),
    createdAt: c.created_at,
  };
}