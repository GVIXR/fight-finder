-- Add the busy filter to GET /matching/candidates: a fighter inside an
-- active sparring match must not be suggested as a partner. The dynamic
-- public.api() from 20261227000000_sessions_and_safety.sql delegates most
-- routes to app.core_api(), so the candidates route is handled here with the
-- same behaviour plus the active-match exclusion.
create or replace function public.api(method text, path text, body jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  clean text := trim(both '/' from path);
  seg text[] := string_to_array(clean, '/');
  route text := method || ' /' || clean;
  me public.profiles; m public.sparring_matches; s public.sparring_sessions; ev public.events;
  c public.communities; rep public.reports; th public.forum_threads;
  id_ bigint; other_id bigint; t text; res jsonb; days int; lim int;
begin
  -- "/a/12/b" becomes "/a/#/b"; the id is in id_.
  route := regexp_replace(route, '/\d+(?=/|$)', '/#', 'g');
  id_ := substring(clean from '/(\d{1,18})(?:/|$)')::bigint;
  if not (route = any(array['GET /fighters', 'DELETE /fighters/me/location', 'PUT /fighters/me/avatar', 'GET /sparring/sessions',
      'GET /matching/candidates',
      'POST /sparring/matches/#/sessions', 'POST /sparring/sessions/#/confirm', 'POST /sparring/sessions/#/decline',
      'POST /sparring/sessions/#/cancel', 'POST /sparring/sessions/#/feedback', 'PATCH /events/#', 'POST /events/#/cancel',
      'DELETE /communities/threads/#', 'GET /admin/reports', 'POST /admin/reports/#/resolve'])
      or (method = 'POST' and seg[1] = 'communities' and seg[3] = 'leave')) then
    return app.core_api(method, path, body);
  end if;

  select * into me from public.profiles where auth_id = auth.uid();
  if me.id is null then perform app.fail(401, 'unauthorized', 'Authentication required.'); end if;
  if me.suspended_until > now() then perform app.fail(403, 'suspended', 'Account suspended.'); end if;

  if route = 'GET /fighters' then
    -- A radius without coordinates is measured from the saved location.
    if coalesce(body->>'radiusKm', '') <> '' and body->>'lat' is null then
      if me.lat is null or me.lng is null then perform app.fail(400, 'no_location', 'Save your location in Profile first.'); end if;
      body := body || jsonb_build_object('lat', me.lat, 'lng', me.lng);
    end if;
    return app.core_api(method, path, body);

  elsif route = 'DELETE /fighters/me/location' then
    update public.profiles set lat = null, lng = null where id = me.id;
    return '{"ok":true}';

  elsif route = 'PUT /fighters/me/avatar' then
    t := body->>'path';
    if t is not null and t !~ ('^' || me.auth_id || '/[a-z0-9-]{1,40}\.jpg$') then
      perform app.fail(400, 'invalid', 'Invalid photo.');
    end if;
    update public.profiles set avatar_path = t where id = me.id;
    return jsonb_build_object('fighter', app.card(me.id));

  -- ---------- sessions ----------
  elsif route = 'GET /sparring/sessions' then
    return jsonb_build_object('sessions', (select coalesce(jsonb_agg(app.session(x.id, me.id) order by x.starts_at), '[]') from (
      select ss.id, ss.starts_at from public.sparring_sessions ss join public.sparring_matches mm on mm.id = ss.match_id
      where me.id in (mm.a_id, mm.b_id) and ss.status in ('proposed', 'confirmed') and ss.starts_at > now() - interval '30 days'
        and not (ss.status = 'proposed' and ss.starts_at < now())
        and not exists(select 1 from public.blocks where blocked_id = me.id and blocker_id in (mm.a_id, mm.b_id))
      order by ss.starts_at limit 100) x));

  elsif route = 'POST /sparring/matches/#/sessions' then
    select * into m from public.sparring_matches where id = id_ for update;
    if m.id is null or me.id not in (m.a_id, m.b_id) then perform app.fail(404, 'not_found', 'Match not found.'); end if;
    if m.status <> 'active' then perform app.fail(409, 'ended', 'This match has ended.'); end if;
    if (body->>'startsAt') is null or (body->>'startsAt')::timestamptz not between now() and now() + interval '180 days' then
      perform app.fail(400, 'invalid', 'Pick a time within the next 180 days.');
    end if;
    if length(trim(coalesce(body->>'venueName', ''))) < 3 then perform app.fail(400, 'invalid', 'Enter the gym or venue.'); end if;
    -- One upcoming session per match: a new proposal replaces the previous one.
    update public.sparring_sessions set status = 'cancelled'
      where match_id = m.id and status in ('proposed', 'confirmed') and starts_at > now();
    insert into public.sparring_sessions(match_id, proposed_by, starts_at, venue_name, note)
      values (m.id, me.id, (body->>'startsAt')::timestamptz, trim(body->>'venueName'), trim(coalesce(body->>'note', '')))
      returning * into s;
    perform app.notify(case when m.a_id = me.id then m.b_id else m.a_id end, 'session_proposed',
      jsonb_build_object('sessionId', s.id, 'by', me.nickname, 'startsAt', s.starts_at, 'venueName', s.venue_name));
    return jsonb_build_object('session', app.session(s.id, me.id));

  elsif seg[1] = 'sparring' and seg[2] = 'sessions' then
    select mm.* into m from public.sparring_matches mm join public.sparring_sessions ss on ss.match_id = mm.id
      where ss.id = id_ for update of mm;
    if m.id is null or me.id not in (m.a_id, m.b_id) then perform app.fail(404, 'not_found', 'Session not found.'); end if;
    select * into s from public.sparring_sessions where id = id_;
    other_id := case when m.a_id = me.id then m.b_id else m.a_id end;
    if seg[4] = 'feedback' then
      if s.status <> 'confirmed' or s.starts_at not between now() - interval '30 days' and now() then
        perform app.fail(409, 'not_open', 'Feedback opens after a confirmed session and closes 30 days later.');
      end if;
      if (body->>'attended') is null or ((body->>'attended')::boolean and (body->>'feltSafe') is null) then
        perform app.fail(400, 'invalid', 'Please answer every question.');
      end if;
      insert into public.session_feedback(session_id, author_id, subject_id, attended, felt_safe)
        values (s.id, me.id, other_id, (body->>'attended')::boolean,
          case when (body->>'attended')::boolean then (body->>'feltSafe')::boolean end) on conflict do nothing;
      if not found then perform app.fail(409, 'duplicate', 'You already gave feedback for this session.'); end if;
      return '{"ok":true}';
    end if;
    if s.starts_at < now() or s.status not in ('proposed', 'confirmed') or (seg[4] <> 'cancel' and s.status <> 'proposed') then
      perform app.fail(409, 'not_open', 'This session can no longer be changed.');
    end if;
    if seg[4] <> 'cancel' and s.proposed_by = me.id then
      perform app.fail(403, 'forbidden', 'The other fighter has to answer this proposal.');
    end if;
    t := case seg[4] when 'confirm' then 'confirmed' when 'decline' then 'declined' else 'cancelled' end;
    update public.sparring_sessions set status = t where id = s.id;
    perform app.notify(other_id, 'session_' || t,
      jsonb_build_object('sessionId', s.id, 'by', me.nickname, 'startsAt', s.starts_at, 'venueName', s.venue_name));
    return jsonb_build_object('session', app.session(s.id, me.id));

  -- ---------- events ----------
  elsif seg[1] = 'events' then
    select * into ev from public.events where id = id_ for update;
    if ev.id is null then perform app.fail(404, 'not_found', 'Event not found.'); end if;
    if ev.organizer_id <> me.id then perform app.fail(403, 'forbidden', 'Only the organizer can change this event.'); end if;
    if ev.registration_status <> 'open' or ev.starts_at < now() then
      perform app.fail(409, 'closed', 'This event can no longer be changed.');
    end if;
    if method = 'POST' then
      update public.events set registration_status = 'cancelled' where id = ev.id;
      t := 'event_cancelled';
    else
      if (body->>'startsAt')::timestamptz < now() then perform app.fail(400, 'invalid', 'The event must start in the future.'); end if;
      if (body->>'capacity')::int < (select count(*) from public.event_registrations where event_id = ev.id and status = 'registered') then
        perform app.fail(409, 'capacity', 'More people are already registered than that capacity.');
      end if;
      update public.events e set title = coalesce(trim(body->>'title'), e.title), description = coalesce(body->>'description', e.description),
        discipline = coalesce(trim(body->>'discipline'), e.discipline), format = coalesce(body->>'format', e.format),
        ruleset = coalesce(body->>'ruleset', e.ruleset), venue_name = coalesce(body->>'venueName', e.venue_name),
        city = coalesce(body->>'city', e.city), starts_at = coalesce((body->>'startsAt')::timestamptz, e.starts_at),
        ends_at = case when (body->>'startsAt')::timestamptz >= e.ends_at then null else e.ends_at end,
        capacity = coalesce((body->>'capacity')::int, e.capacity),
        safety_requirements = coalesce(body->'safetyRequirements', e.safety_requirements) where e.id = ev.id;
      perform app.fill_event(ev.id);
      t := 'event_updated';
    end if;
    perform app.notify(r.user_id, t, jsonb_build_object('eventId', ev.id, 'title', ev.title))
      from public.event_registrations r where r.event_id = ev.id and r.user_id <> me.id;
    return jsonb_build_object('event', app.event(ev.id));

  -- ---------- communities ----------
  elsif route = 'DELETE /communities/threads/#' then
    select * into th from public.forum_threads where id = id_;
    if th.id is null then perform app.fail(404, 'not_found', 'Thread not found.'); end if;
    if th.author_id <> me.id and not exists(select 1 from public.community_members
        where community_id = th.community_id and user_id = me.id and role in ('owner', 'moderator')) then
      perform app.fail(403, 'forbidden', 'Only community moderators or the author can delete this thread.');
    end if;
    delete from public.forum_threads where id = th.id;
    return '{"ok":true}';

  elsif seg[1] = 'communities' then  -- leave: an owner hands the community over
    select * into c from public.communities where slug = seg[2] for update;
    if c.owner_id = me.id then
      select user_id into other_id from public.community_members where community_id = c.id and user_id <> me.id order by joined_at, user_id limit 1;
      if other_id is null then
        perform app.fail(409, 'last_owner', 'You are the only member, so this crew needs you. Invite someone before leaving.');
      end if;
      update public.communities set owner_id = other_id where id = c.id;
      update public.community_members set role = 'owner' where community_id = c.id and user_id = other_id;
    end if;
    return app.core_api(method, path, body);

  elsif route = 'GET /matching/candidates' then
    if not exists(select 1 from public.fighter_profiles where user_id=me.id and primary_discipline<>'') then
      return '{"total":0,"candidates":[],"needsProfile":true}';
    end if;
    lim := least(greatest(coalesce((body->>'limit')::int,20),1),50);
    select coalesce(jsonb_agg(jsonb_build_object('fighter',app.card(id),'score',sc) order by (sc->>'total')::int desc, id),'[]') into res from (
      select x.id, app.score(me.id,x.id) as sc from public.profiles x join public.fighter_profiles p on p.user_id=x.id
      where x.id<>me.id and p.looking_for_sparring and p.primary_discipline<>'' and not app.blocked(me.id,x.id)
        and (x.suspended_until is null or x.suspended_until < now())
        -- busy: a fighter inside an active match is not free to be suggested
        and not exists (select 1 from public.sparring_matches mm
          where mm.status='active' and x.id in (mm.a_id, mm.b_id))
      order by (app.score(me.id,x.id)->>'total')::int desc, x.id limit lim) s;
    return jsonb_build_object('total', jsonb_array_length(res), 'candidates', res);

  end if;

  if not me.is_admin then perform app.fail(403, 'forbidden', 'Admin only.'); end if;
  if method = 'GET' then
    return jsonb_build_object('reports', (select coalesce(jsonb_agg(x order by (x.status = 'open') desc, x.id desc), '[]') from (
      select p.id, p.reporter_id, p.target_kind, p.target_id, p.reason, p.details, p.status, p.created_at, p.content,
        a.nickname as reporter_nickname, b.nickname as target_nickname, b.avatar_path as target_avatar
      from public.reports p left join public.profiles a on a.id = p.reporter_id left join public.profiles b on b.id = p.target_user_id
      order by (p.status = 'open') desc, p.id desc limit 200) x));
  end if;
  select * into rep from public.reports where id = id_ for update;
  if rep.id is null then perform app.fail(404, 'not_found', 'Report not found.'); end if;
  if rep.status <> 'open' then perform app.fail(409, 'resolved', 'Report already resolved.'); end if;
  t := body->>'action';
  if t = 'suspend' then
    days := coalesce((body->>'days')::int, 7);
    if days not between 1 and 365 then perform app.fail(400, 'invalid', 'Days must be 1-365.'); end if;
    if rep.target_user_id is null then perform app.fail(404, 'not_found', 'That account no longer exists.'); end if;
    update public.profiles set suspended_until = now() + make_interval(days => days) where id = rep.target_user_id;
  elsif t = 'remove' then
    case rep.target_kind
      when 'message' then delete from public.messages where id = rep.target_id;
      when 'thread' then delete from public.forum_threads where id = rep.target_id;
      when 'post' then delete from public.forum_posts where id = rep.target_id;
      when 'event' then
        perform app.notify(r.user_id, 'event_cancelled', jsonb_build_object('eventId', e.id, 'title', e.title))
          from public.event_registrations r join public.events e on e.id = r.event_id where e.id = rep.target_id;
        delete from public.events where id = rep.target_id;
      else update public.profiles set avatar_path = null, bio = '' where id = rep.target_id;
    end case;
  elsif t is distinct from 'dismiss' then perform app.fail(400, 'invalid', 'Invalid action.');
  end if;
  update public.reports set status = 'resolved', resolved_by = me.id, resolved_at = now() where id = rep.id;
  return '{"ok":true}';
end $$;
revoke all on function public.api(text, text, jsonb) from public;
grant execute on function public.api(text, text, jsonb) to anon, authenticated;
