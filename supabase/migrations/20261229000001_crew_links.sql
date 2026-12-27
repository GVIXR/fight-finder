-- Crew photo, social links and editing; reports for crews. Match suggestions leave out your own partners
-- and open requests, but no longer hide someone from everybody because they have one active match.
-- public.api() handles the routes below and passes the rest to the previous version, app.api_v2().
alter table public.communities
  add column links jsonb not null default '{}' check (jsonb_typeof(links) = 'object'),
  add column avatar_path text;

create or replace function app.community(cid bigint) returns jsonb language sql stable as $$
  select jsonb_build_object('id',id,'slug',slug,'name',name,'description',description,'city',city,'region',region,
    'country',country,'disciplines',disciplines,'owner',app.card(owner_id),'createdAt',created_at,
    'links',links,'avatar',avatar_path,
    'memberCount',(select count(*) from public.community_members m where m.community_id=c.id))
  from public.communities c where id=cid
$$;

-- Each link must point to its own platform, so a button labelled "Instagram" cannot lead elsewhere.
create function app.clean_links(input jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
declare k text; v text; hosts text; res jsonb := '{}';
begin
  if jsonb_typeof(input) is distinct from 'object' then perform app.fail(400, 'invalid', 'Invalid links.'); end if;
  for k, v in select key, trim(value) from jsonb_each_text(input) loop
    continue when coalesce(v, '') = '';
    hosts := case k when 'instagram' then 'instagram\.com' when 'tiktok' then 'tiktok\.com'
      when 'facebook' then '(facebook|fb)\.com' when 'youtube' then '(youtube\.com|youtu\.be)'
      when 'whatsapp' then '(whatsapp\.com|wa\.me)' when 'telegram' then 't\.me' when 'x' then '(x|twitter)\.com'
      when 'website' then '[a-z0-9-]+(\.[a-z0-9-]+)+' end;
    if hosts is null or length(v) > 300 or v !~* ('^https://([a-z0-9-]+\.)*' || hosts || '(/[^\s"<>\\]*)?$') then
      perform app.fail(400, 'invalid_link', 'This is not a valid ' || left(k, 20) || ' link.');
    end if;
    res := res || jsonb_build_object(k, v);
  end loop;
  return res;
end $$;

alter table public.reports drop constraint reports_target_kind_check;
alter table public.reports add constraint reports_target_kind_check
  check (target_kind in ('user', 'message', 'thread', 'post', 'event', 'community'));

create or replace function app.on_report() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  case new.target_kind
    when 'user' then
      select id, concat_ws(E'\n', nickname, nullif(bio, '')) into new.target_user_id, new.content
        from public.profiles where id = new.target_id;
    when 'message' then  -- only messages the reporter received
      select sender_id, body into new.target_user_id, new.content
        from public.messages where id = new.target_id and recipient_id = new.reporter_id;
    when 'thread' then
      select author_id, concat_ws(E'\n', title, nullif(body, '')) into new.target_user_id, new.content
        from public.forum_threads where id = new.target_id;
    when 'post' then
      select author_id, body into new.target_user_id, new.content from public.forum_posts where id = new.target_id;
    when 'event' then
      select organizer_id, concat_ws(E'\n', title, nullif(description, '')) into new.target_user_id, new.content
        from public.events where id = new.target_id;
    when 'community' then
      select owner_id, concat_ws(E'\n', name, nullif(description, ''),
          (select string_agg(value, E'\n') from jsonb_each_text(links))) into new.target_user_id, new.content
        from public.communities where id = new.target_id;
    else null;
  end case;
  if new.target_user_id is null then perform app.fail(404, 'not_found', 'That content no longer exists.'); end if;
  return new;
end $$;

alter function public.api(text, text, jsonb) set schema app;
alter function app.api(text, text, jsonb) rename to api_v2;
revoke all on function app.api_v2(text, text, jsonb) from public, anon, authenticated;

create function public.api(method text, path text, body jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  clean text := trim(both '/' from path);
  seg text[] := string_to_array(clean, '/');
  route text := method || ' /' || clean;
  me public.profiles; c public.communities; rep public.reports; res jsonb; lim int; photo text;
begin
  if not (route in ('GET /matching/candidates', 'POST /communities')
      or (method = 'PATCH' and seg[1] = 'communities' and cardinality(seg) = 2)
      or (route ~ '^POST /admin/reports/\d{1,18}/resolve$' and body->>'action' = 'remove')) then
    return app.api_v2(method, path, body);
  end if;

  select * into me from public.profiles where auth_id = auth.uid();
  if me.id is null then perform app.fail(401, 'unauthorized', 'Authentication required.'); end if;
  if me.suspended_until > now() then perform app.fail(403, 'suspended', 'Account suspended.'); end if;

  if route = 'GET /matching/candidates' then
    if not exists(select 1 from public.fighter_profiles where user_id = me.id and primary_discipline <> '') then
      return app.api_v2(method, path, body);
    end if;
    lim := least(greatest(coalesce((body->>'limit')::int, 20), 1), 50);
    select coalesce(jsonb_agg(jsonb_build_object('fighter', app.card(s.id), 'score', s.sc) order by (s.sc->>'total')::int desc, s.id), '[]')
      into res from (
        select x.id, app.score(me.id, x.id) as sc from public.profiles x join public.fighter_profiles p on p.user_id = x.id
        where x.id <> me.id and p.looking_for_sparring and p.primary_discipline <> '' and not app.blocked(me.id, x.id)
          and (x.suspended_until is null or x.suspended_until < now())
          and not exists(select 1 from public.sparring_matches m where m.status = 'active'
            and ((m.a_id = me.id and m.b_id = x.id) or (m.a_id = x.id and m.b_id = me.id)))
          and not exists(select 1 from public.sparring_requests q where q.status = 'pending' and q.expires_at > now()
            and ((q.requester_id = me.id and q.addressee_id = x.id) or (q.requester_id = x.id and q.addressee_id = me.id)))
        order by (app.score(me.id, x.id)->>'total')::int desc, x.id limit lim) s;
    return jsonb_build_object('total', jsonb_array_length(res), 'candidates', res);

  elsif method = 'POST' and seg[1] = 'admin' then
    select * into rep from public.reports where id = seg[3]::bigint for update;
    if not me.is_admin or rep.id is null or rep.status <> 'open' or rep.target_kind <> 'community' then
      return app.api_v2(method, path, body);
    end if;
    update public.communities set description = '', links = '{}', avatar_path = null where id = rep.target_id;
    update public.reports set status = 'resolved', resolved_by = me.id, resolved_at = now() where id = rep.id;
    return '{"ok":true}';
  end if;

  -- ---------- create or edit a crew ----------
  photo := body->>'avatar';
  if photo is not null and photo !~ ('^' || me.auth_id || '/[a-z0-9-]{1,40}\.jpg$') then
    perform app.fail(400, 'invalid', 'Invalid photo.');
  end if;
  if method = 'POST' then
    res := app.clean_links(coalesce(body->'links', '{}'));
    c.id := (app.api_v2(method, path, body)->'community'->>'id')::bigint;
    update public.communities set links = res, avatar_path = photo where id = c.id;
  else
    select * into c from public.communities where slug = seg[2] for update;
    if c.id is null then perform app.fail(404, 'not_found', 'Community not found.'); end if;
    if c.owner_id is distinct from me.id then perform app.fail(403, 'forbidden', 'Only the owner can edit this crew.'); end if;
    update public.communities x set name = coalesce(trim(body->>'name'), x.name), description = coalesce(trim(body->>'description'), x.description),
      city = coalesce(trim(body->>'city'), x.city), disciplines = coalesce(body->'disciplines', x.disciplines),
      links = case when body ? 'links' then app.clean_links(body->'links') else x.links end,
      avatar_path = case when body ? 'avatar' then photo else x.avatar_path end where x.id = c.id;
  end if;
  return jsonb_build_object('community', app.community(c.id) || '{"yourRole":"owner"}');
end $$;
revoke all on function public.api(text, text, jsonb) from public;
grant execute on function public.api(text, text, jsonb) to anon, authenticated;
