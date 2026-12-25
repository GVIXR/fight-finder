-- The whole backend: one entry point replacing the Express routes.
create or replace function public.api(method text, path text, body jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  seg text[] := string_to_array(trim(both '/' from path), '/');
  r0 text := seg[1]; r1 text := seg[2]; r2 text := seg[3]; r3 text := seg[4];
  me public.profiles; u auth.users; q public.sparring_requests; ev public.events; rep public.reports;
  m public.sparring_matches; other public.profiles; c public.communities;
  n bigint; other_id bigint; t text; res jsonb; lim int; vlat numeric; vlng numeric;
  route text := method || ' /' || trim(both '/' from path);
begin
  select * into u from auth.users where id = auth.uid();
  select * into me from public.profiles where auth_id = auth.uid();
  if me.suspended_until > now() then perform app.fail(403,'suspended','Account suspended.'); end if;

  -- public reads
  if route = 'GET /events' then
    select coalesce(jsonb_agg(app.event(e.id) order by e.starts_at),'[]') into res from (
      select id, starts_at from public.events e where registration_status <> 'deleted' and starts_at > now() - interval '1 day'
        and (coalesce(body->>'city','')='' or city ilike '%'||(body->>'city')||'%')
        and (coalesce(body->>'discipline','')='' or discipline = body->>'discipline')
      order by starts_at limit 100) e;
    return jsonb_build_object('total', jsonb_array_length(res), 'events', res);
  elsif method='GET' and r0='events' and r1 ~ '^\d+$' and r2 is null then
    res := app.event(r1::bigint);
    if res is null then perform app.fail(404,'not_found','Event not found.'); end if;
    if me.id is not null then
      res := res || jsonb_build_object('yourRegistration',(select jsonb_build_object('status',status,'weight_kg',weight_kg)
        from public.event_registrations where event_id=r1::bigint and user_id=me.id));
    end if;
    return jsonb_build_object('event', res);
  elsif route = 'GET /communities' then
    t := coalesce(body->>'q','');
    select coalesce(jsonb_agg(app.community(x.id) - 'owner' order by x.created_at desc),'[]') into res from (
      select id, created_at from public.communities where t='' or name ilike '%'||t||'%'
        or description ilike '%'||t||'%' or city ilike '%'||t||'%' order by created_at desc limit 50) x;
    return jsonb_build_object('communities', res);
  elsif method='GET' and r0='communities' and r1 is not null and r2 is null then
    select * into c from public.communities where slug=r1;
    if c.id is null then perform app.fail(404,'not_found','Community not found.'); end if;
    return jsonb_build_object('community', app.community(c.id) || jsonb_build_object('yourRole',
      (select role from public.community_members where community_id=c.id and user_id=me.id)));
  elsif method='GET' and r0='communities' and r1='threads' and r3='posts' then
    select jsonb_build_object('id',id,'community_id',community_id,'title',title,'body',body_) into res
      from (select id, community_id, title, forum_threads.body as body_ from public.forum_threads where id=r2::bigint) x;
    if res is null then perform app.fail(404,'not_found','Thread not found.'); end if;
    return jsonb_build_object('thread', res, 'posts', (select coalesce(jsonb_agg(x order by x.created_at),'[]') from (
      select p.id, p.body, p.created_at, p.author_id, a.nickname as author from public.forum_posts p
      join public.profiles a on a.id=p.author_id where p.thread_id=r2::bigint order by p.created_at limit 200) x));
  elsif method='GET' and r0='communities' and r2='threads' then
    select * into c from public.communities where slug=r1;
    if c.id is null then perform app.fail(404,'not_found','Community not found.'); end if;
    return jsonb_build_object('threads', (select coalesce(jsonb_agg(x order by x.created_at desc),'[]') from (
      select th.*, a.nickname as author, (select count(*) from public.forum_posts p where p.thread_id=th.id) as "postCount"
      from public.forum_threads th join public.profiles a on a.id=th.author_id
      where th.community_id=c.id order by th.created_at desc limit 50) x));
  end if;

  -- everything below requires a signed-in user with a profile
  if me.id is null then perform app.fail(401,'unauthorized','Authentication required.'); end if;

  if route = 'GET /auth/me' then
    return jsonb_build_object('user', app.card(me.id) || jsonb_build_object('isAdmin',me.is_admin,
        'emailVerified', u.email_confirmed_at is not null),
      'email', u.email, 'age', extract(year from age(me.birth_date)),
      'location', jsonb_build_object('lat',me.lat,'lng',me.lng),
      'availability', (select availability from public.fighter_profiles where user_id=me.id));

  elsif route = 'DELETE /auth/account' then
    if u.encrypted_password is distinct from extensions.crypt(coalesce(body->>'password',''), u.encrypted_password) then
      perform app.fail(401,'invalid_password','Invalid password.');
    end if;
    for n in select id from public.communities where owner_id=me.id loop
      select user_id into other_id from public.community_members where community_id=n and user_id<>me.id order by joined_at, user_id limit 1;
      if other_id is null then delete from public.communities where id=n;
      else
        update public.communities set owner_id=other_id where id=n;
        update public.community_members set role='owner' where community_id=n and user_id=other_id;
      end if;
    end loop;
    delete from auth.users where id=u.id;  -- cascades the profile and everything owned
    return '{"deleted":true}';

  elsif route = 'GET /fighters' then
    lim := least(greatest(coalesce((body->>'limit')::int,20),1),50);
    vlat := (body->>'lat')::numeric; vlng := (body->>'lng')::numeric; t := coalesce(body->>'q','');
    with found as (
      select x.id, case when vlat is not null and vlng is not null and x.lat is not null and x.lng is not null
        then app.km(vlat,vlng,x.lat,x.lng) end as km
      from public.profiles x join public.fighter_profiles p on p.user_id=x.id
      where x.id<>me.id and p.primary_discipline<>'' and not app.blocked(me.id,x.id)
        and (x.suspended_until is null or x.suspended_until < now())
        and (t='' or x.nickname ilike '%'||t||'%' or x.city ilike '%'||t||'%')
        and (coalesce(body->>'discipline','')='' or p.primary_discipline=body->>'discipline' or p.disciplines ? (body->>'discipline'))
        and (coalesce(body->>'skillLevel','')='' or p.skill_level=body->>'skillLevel')
        and (coalesce(body->>'weightMin','')='' or p.weight_kg >= (body->>'weightMin')::numeric)
        and (coalesce(body->>'weightMax','')='' or p.weight_kg <= (body->>'weightMax')::numeric)
      limit 300),
    kept as (
      select id, km, row_number() over (order by km nulls last, id) as pos from found
      where vlat is null or vlng is null or (km is not null and (body->>'radiusKm' is null or km <= (body->>'radiusKm')::numeric)))
    select jsonb_build_object('total', (select count(*) from kept), 'fighters', coalesce((select jsonb_agg(
      app.card(id) || case when km is null then '{}'::jsonb else jsonb_build_object('distanceBand',
        case when km<1 then '<1 km' when km<5 then '1–5 km' when km<10 then '5–10 km' when km<25 then '10–25 km'
          when km<50 then '25–50 km' when km<100 then '50–100 km' else '>100 km' end) end order by pos)
      from kept where pos > coalesce((body->>'offset')::int,0) and pos <= coalesce((body->>'offset')::int,0)+lim),'[]')) into res;
    return res;

  elsif method='GET' and r0='fighters' and r1 ~ '^\d+$' then
    res := app.card(r1::bigint);
    if res is null or app.blocked(me.id, r1::bigint) then perform app.fail(404,'not_found','Fighter not found.'); end if;
    return jsonb_build_object('fighter', res);

  elsif route = 'PUT /fighters/me/profile' then
    update public.fighter_profiles set
      primary_discipline=trim(body->>'primaryDiscipline'), disciplines=coalesce(body->'disciplines','[]'),
      skill_level=body->>'skillLevel', experience_years=coalesce((body->>'experienceYears')::int,0),
      weight_kg=(body->>'weightKg')::numeric, height_cm=(body->>'heightCm')::int,
      preferred_styles=coalesce(body->'preferredStyles','[]'), training_types=coalesce(body->'trainingTypes','[]'),
      availability=coalesce(body->'availability','[]'), looking_for_sparring=coalesce((body->>'lookingForSparring')::boolean,true),
      about_safety=coalesce(body->>'aboutSafety','')
    where user_id=me.id;
    return jsonb_build_object('fighter', app.card(me.id));

  elsif route = 'PATCH /fighters/me' then
    if exists(select 1 from public.profiles where nickname=body->>'nickname' and id<>me.id) then
      perform app.fail(409,'nickname_taken','This nickname is already in use.');
    end if;
    update public.profiles x set nickname=coalesce(body->>'nickname',x.nickname), bio=coalesce(body->>'bio',x.bio),
      city=coalesce(trim(body->>'city'),x.city), region=coalesce(trim(body->>'region'),x.region),
      country=coalesce(trim(body->>'country'),x.country),
      lat=coalesce(round((body->>'lat')::numeric,2),x.lat), lng=coalesce(round((body->>'lng')::numeric,2),x.lng)
    where x.id=me.id;
    return jsonb_build_object('fighter', app.card(me.id));

  elsif route = 'GET /matching/candidates' then
    if not exists(select 1 from public.fighter_profiles where user_id=me.id and primary_discipline<>'') then
      return '{"total":0,"candidates":[],"needsProfile":true}';
    end if;
    lim := least(greatest(coalesce((body->>'limit')::int,20),1),50);
    select coalesce(jsonb_agg(jsonb_build_object('fighter',app.card(id),'score',sc) order by (sc->>'total')::int desc, id),'[]') into res from (
      select x.id, app.score(me.id,x.id) as sc from public.profiles x join public.fighter_profiles p on p.user_id=x.id
      where x.id<>me.id and p.looking_for_sparring and p.primary_discipline<>'' and not app.blocked(me.id,x.id)
        and (x.suspended_until is null or x.suspended_until < now())
      order by (app.score(me.id,x.id)->>'total')::int desc, x.id limit lim) s;
    return jsonb_build_object('total', jsonb_array_length(res), 'candidates', res);

  elsif route = 'POST /sparring/requests' then
    if u.email_confirmed_at is null then perform app.fail(403,'verify_email','Verify your email before sending sparring requests.'); end if;
    other_id := (body->>'addresseeId')::bigint;
    if other_id = me.id then perform app.fail(400,'self_request','You cannot invite yourself.'); end if;
    if (body->>'safetyAck') is distinct from 'true' then perform app.fail(400,'safety_ack','You must acknowledge the sparring safety agreement.'); end if;
    select * into other from public.profiles where id=other_id;
    if other.id is null then perform app.fail(404,'not_found','Fighter not found.'); end if;
    if not app.adult(me.birth_date) or not app.adult(other.birth_date) then perform app.fail(403,'age_restricted','Sparring is 18+ only.'); end if;
    if app.blocked(me.id,other.id) or other.suspended_until > now() then perform app.fail(403,'unavailable','This fighter is not accepting requests.'); end if;
    perform pg_advisory_xact_lock(hashtextextended(least(me.id,other.id)||':'||greatest(me.id,other.id), 0));
    if exists(select 1 from public.sparring_requests where status='pending' and expires_at>now()
        and ((requester_id=me.id and addressee_id=other.id) or (requester_id=other.id and addressee_id=me.id))) then
      perform app.fail(409,'duplicate','There is already a pending sparring request between you.');
    end if;
    insert into public.sparring_requests(requester_id,addressee_id,message,ruleset,venue_type,gear_required,safety_ack)
      values (me.id,other.id,coalesce(body->>'message',''),coalesce(body->>'ruleset','light-contact'),
        coalesce(body->>'venueType','gym'),coalesce(body->'gearRequired','[]'),true) returning id into n;
    perform app.notify(other.id,'sparring_request',jsonb_build_object('requestId',n,'from',me.nickname));
    return jsonb_build_object('request', app.request(n, me.id));

  elsif route = 'GET /sparring/requests' then
    return jsonb_build_object('requests', (select coalesce(jsonb_agg(app.request(id,me.id) order by created_at desc),'[]') from (
      select id, created_at from public.sparring_requests
      where case when body->>'box'='out' then requester_id=me.id else addressee_id=me.id end
      order by created_at desc limit 100) x));

  elsif method='POST' and r0='sparring' and r1='requests' and r3 in ('accept','decline','cancel') then
    select * into q from public.sparring_requests where id=r2::bigint for update;
    if q.id is null then perform app.fail(404,'not_found','Request not found.'); end if;
    if (r3='cancel' and q.requester_id<>me.id) or (r3<>'cancel' and q.addressee_id<>me.id) then
      perform app.fail(403,'forbidden','You cannot do that with this request.');
    end if;
    if q.status<>'pending' then perform app.fail(409,'not_pending','This request is no longer pending.'); end if;
    if r3='accept' then
      if q.expires_at < now() then perform app.fail(410,'expired','This request has expired.'); end if;
      select * into other from public.profiles where id=q.requester_id;
      if not app.adult(me.birth_date) or not app.adult(other.birth_date) then perform app.fail(403,'age_restricted','Sparring is 18+ only.'); end if;
      if app.blocked(me.id,other.id) then perform app.fail(403,'unavailable','This fighter is not available.'); end if;
      update public.sparring_requests set status='accepted', responded_at=now() where id=q.id;
      insert into public.sparring_matches(request_id,a_id,b_id) values (q.id,q.requester_id,q.addressee_id);
      perform app.notify(q.requester_id,'sparring_accepted',jsonb_build_object('requestId',q.id,'by',me.nickname));
    else
      update public.sparring_requests set status=case r3 when 'decline' then 'declined' else 'cancelled' end, responded_at=now() where id=q.id;
      if r3='cancel' then perform app.notify(q.addressee_id,'sparring_cancelled',jsonb_build_object('requestId',q.id)); end if;
    end if;
    return jsonb_build_object('request', app.request(q.id, me.id));

  elsif route = 'GET /sparring/matches' then
    return jsonb_build_object('matches', (select coalesce(jsonb_agg(jsonb_build_object('id',id,
      'partner', app.card(case when a_id=me.id then b_id else a_id end), 'createdAt', created_at,
      'request', app.request(request_id, me.id)) order by created_at desc),'[]')
      from public.sparring_matches where me.id in (a_id,b_id) and status='active'));

  elsif method='POST' and r0='sparring' and r1='matches' and r3='end' then
    select * into m from public.sparring_matches where id=r2::bigint for update;
    if m.id is null then perform app.fail(404,'not_found','Match not found.'); end if;
    if me.id not in (m.a_id,m.b_id) then perform app.fail(403,'forbidden','Not your match.'); end if;
    update public.sparring_matches set status='ended' where id=m.id;
    update public.sparring_requests set status='ended' where id=m.request_id and status='accepted';
    perform app.notify(case when m.a_id=me.id then m.b_id else m.a_id end,'match_ended',jsonb_build_object('matchId',m.id));
    return '{"ok":true}';

  elsif route = 'GET /messages/conversations' then
    return jsonb_build_object('conversations', (select coalesce(jsonb_agg(jsonb_build_object('partner',app.card(p.pid),
      'lastMessage',(select jsonb_build_object('body',x.body,'createdAt',x.created_at,'fromMe',x.sender_id=me.id) from public.messages x
        where (x.sender_id=me.id and x.recipient_id=p.pid) or (x.sender_id=p.pid and x.recipient_id=me.id) order by x.id desc limit 1),
      'unread',(select count(*) from public.messages x where x.sender_id=p.pid and x.recipient_id=me.id and x.read_at is null))),'[]')
      from (select distinct case when a_id=me.id then b_id else a_id end as pid from public.sparring_matches
        where me.id in (a_id,b_id) and status='active') p where not app.blocked(me.id,p.pid)));

  elsif (method='GET' and r0='messages' and r1='conversations' and r2 is not null) or route='POST /messages' then
    other_id := case when method='GET' then r2::bigint else (body->>'recipientId')::bigint end;
    if other_id = me.id then perform app.fail(400,'self_message','You cannot message yourself.'); end if;
    if app.blocked(me.id,other_id) then perform app.fail(403,'blocked','You cannot message this user.'); end if;
    if not exists(select 1 from public.sparring_requests where status='accepted'
        and ((requester_id=me.id and addressee_id=other_id) or (requester_id=other_id and addressee_id=me.id))) then
      perform app.fail(403,'not_matched','Messaging is only available between accepted sparring partners. Send a sparring request first.');
    end if;
    if method='POST' then
      insert into public.messages(sender_id,recipient_id,body) values (me.id,other_id,trim(body->>'body')) returning id into n;
      perform app.notify(other_id,'message',jsonb_build_object('from',me.nickname));
      return jsonb_build_object('message',jsonb_build_object('id',n,'body',trim(body->>'body')));
    end if;
    update public.messages set read_at=now() where sender_id=other_id and recipient_id=me.id and read_at is null;
    return jsonb_build_object('partner',app.card(other_id),'messages',(select coalesce(jsonb_agg(x order by x.id),'[]') from (
      select id, sender_id, messages.body, created_at from public.messages
      where (sender_id=me.id and recipient_id=other_id) or (sender_id=other_id and recipient_id=me.id)
      order by id desc limit 200) x));

  elsif route = 'GET /moderation/blocks' then
    return jsonb_build_object('blocked',(select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'nickname',x.nickname)),'[]')
      from public.blocks b join public.profiles x on x.id=b.blocked_id where b.blocker_id=me.id));
  elsif method='POST' and r0='moderation' and r1='blocks' and r3 is null then
    other_id := r2::bigint;
    if other_id=me.id then perform app.fail(400,'invalid_target','Invalid target.'); end if;
    if not exists(select 1 from public.profiles where id=other_id) then perform app.fail(404,'not_found','Fighter not found.'); end if;
    insert into public.blocks(blocker_id,blocked_id) values (me.id,other_id) on conflict do nothing;
    update public.sparring_matches set status='ended' where status='active' and ((a_id=me.id and b_id=other_id) or (a_id=other_id and b_id=me.id));
    return '{"ok":true}';
  elsif method='POST' and r0='moderation' and r1='blocks' and r3='unblock' then
    delete from public.blocks where blocker_id=me.id and blocked_id=r2::bigint;
    return '{"ok":true}';
  elsif route = 'POST /moderation/reports' then
    insert into public.reports(reporter_id,target_kind,target_id,reason,details)
      values (me.id,body->>'targetKind',(body->>'targetId')::bigint,body->>'reason',coalesce(body->>'details',''));
    return '{"ok":true,"message":"Report received. Our moderators will review it."}';

  elsif route = 'GET /notifications' then
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'type',type,'payload',payload,'read',read_at is not null,'createdAt',created_at) order by id desc),'[]')
      into res from (select * from public.notifications where user_id=me.id order by id desc limit 50) x;
    return jsonb_build_object('unread',(select count(*) from public.notifications where user_id=me.id and read_at is null),'notifications',res);
  elsif route = 'POST /notifications/read-all' then
    update public.notifications set read_at=now() where user_id=me.id and read_at is null;
    return '{"ok":true}';

  elsif route = 'POST /events' then
    if not app.adult(me.birth_date) then perform app.fail(403,'age_restricted','Events are 18+ only.'); end if;
    insert into public.events(organizer_id,title,description,discipline,format,ruleset,venue_name,city,region,country,starts_at,ends_at,capacity,safety_requirements)
      values (me.id,trim(body->>'title'),coalesce(body->>'description',''),trim(body->>'discipline'),body->>'format',coalesce(body->>'ruleset',''),
        coalesce(body->>'venueName',''),coalesce(body->>'city',''),coalesce(body->>'region',''),coalesce(body->>'country',''),
        (body->>'startsAt')::timestamptz,(body->>'endsAt')::timestamptz,coalesce((body->>'capacity')::int,50),coalesce(body->'safetyRequirements','[]'))
      returning id into n;
    update public.profiles set is_organizer=true where id=me.id;
    return jsonb_build_object('event', app.event(n));

  elsif method='POST' and r0='events' and r2 in ('register','unregister') then
    select * into ev from public.events where id=r1::bigint for update;  -- serializes capacity decisions
    if ev.id is null then perform app.fail(404,'not_found','Event not found.'); end if;
    if r2='unregister' then
      delete from public.event_registrations where event_id=ev.id and user_id=me.id;
      if not found then perform app.fail(404,'not_registered','You are not registered for this event.'); end if;
      return '{"ok":true}';
    end if;
    if u.email_confirmed_at is null then perform app.fail(403,'verify_email','Verify your email to register for events.'); end if;
    if not app.adult(me.birth_date) then perform app.fail(403,'age_restricted','Events are 18+ only.'); end if;
    if ev.registration_status<>'open' then perform app.fail(409,'closed','Registration is closed for this event.'); end if;
    if exists(select 1 from public.event_registrations where event_id=ev.id and user_id=me.id) then
      perform app.fail(409,'duplicate','You are already registered for this event.');
    end if;
    t := case when (select count(*) from public.event_registrations where event_id=ev.id and status='registered') < ev.capacity
      then 'registered' else 'waitlist' end;
    insert into public.event_registrations(event_id,user_id,weight_kg,status) values (ev.id,me.id,(body->>'weightKg')::numeric,t);
    perform app.notify(ev.organizer_id,'event_registration',jsonb_build_object('eventId',ev.id,'who',me.nickname));
    return jsonb_build_object('registration',jsonb_build_object('status',t,'weightKg',body->'weightKg'),'event',app.event(ev.id));

  elsif method='GET' and r0='events' and r2='registrations' then
    if not exists(select 1 from public.events where id=r1::bigint and organizer_id=me.id) then
      perform app.fail(403,'forbidden','Only the event organizer can view registrations.');
    end if;
    return jsonb_build_object('registrations',(select coalesce(jsonb_agg(jsonb_build_object('status',g.status,'weight_kg',g.weight_kg,
      'nickname',x.nickname) order by g.created_at),'[]') from public.event_registrations g join public.profiles x on x.id=g.user_id where g.event_id=r1::bigint));

  elsif route = 'POST /communities' then
    t := coalesce(nullif(trim(both '-' from left(regexp_replace(lower(body->>'name'),'[^a-z0-9]+','-','g'),48)),''),'community')
      || '-' || substr(md5(random()::text),1,4);
    insert into public.communities(slug,name,description,city,region,country,disciplines,owner_id)
      values (t,trim(body->>'name'),coalesce(body->>'description',''),coalesce(body->>'city',''),coalesce(body->>'region',''),
        coalesce(body->>'country',''),coalesce(body->'disciplines','[]'),me.id) returning id into n;
    insert into public.community_members(community_id,user_id,role) values (n,me.id,'owner');
    return jsonb_build_object('community', app.community(n));

  elsif method='POST' and r0='communities' and r2 in ('join','leave','threads') and r1<>'threads' then
    select * into c from public.communities where slug=r1;
    if c.id is null then perform app.fail(404,'not_found','Community not found.'); end if;
    if r2='join' then
      insert into public.community_members(community_id,user_id) values (c.id,me.id) on conflict do nothing;
      if found and c.owner_id <> me.id then perform app.notify(c.owner_id,'member_joined',jsonb_build_object('communityId',c.id,'who',me.nickname)); end if;
      return jsonb_build_object('community', app.community(c.id) || jsonb_build_object('yourRole',
        (select role from public.community_members where community_id=c.id and user_id=me.id)));
    elsif r2='leave' then
      delete from public.community_members where community_id=c.id and user_id=me.id;
      return '{"ok":true}';
    end if;
    if not exists(select 1 from public.community_members where community_id=c.id and user_id=me.id) then
      perform app.fail(403,'not_member','Join the community to start a discussion.');
    end if;
    insert into public.forum_threads(community_id,author_id,title,body)
      values (c.id,me.id,trim(body->>'title'),coalesce(body->>'body','')) returning id into n;
    return jsonb_build_object('thread',jsonb_build_object('id',n,'title',body->>'title','body',body->>'body'));

  elsif method='POST' and r0='communities' and r1='threads' and r3='posts' then
    select th.community_id into other_id from public.forum_threads th where th.id=r2::bigint;
    if other_id is null then perform app.fail(404,'not_found','Thread not found.'); end if;
    if not exists(select 1 from public.community_members where community_id=other_id and user_id=me.id) then
      perform app.fail(403,'not_member','Join the community to reply.');
    end if;
    insert into public.forum_posts(thread_id,author_id,body) values (r2::bigint,me.id,trim(body->>'body')) returning id into n;
    return jsonb_build_object('post',jsonb_build_object('id',n,'body',trim(body->>'body')));

  elsif method='DELETE' and r0='communities' and r1='posts' then
    select p.author_id, th.community_id into other_id, n from public.forum_posts p
      join public.forum_threads th on th.id=p.thread_id where p.id=r2::bigint;
    if other_id is null then perform app.fail(404,'not_found','Post not found.'); end if;
    if other_id<>me.id and not exists(select 1 from public.community_members where community_id=n and user_id=me.id and role in ('owner','moderator')) then
      perform app.fail(403,'forbidden','Only community moderators or the author can delete this post.');
    end if;
    delete from public.forum_posts where id=r2::bigint;
    return '{"ok":true}';

  elsif r0='admin' then
    if not me.is_admin then perform app.fail(403,'forbidden','Admin only.'); end if;
    if route='GET /admin/reports' then
      return jsonb_build_object('reports',(select coalesce(jsonb_agg(x order by x.id desc),'[]') from (
        select p.id,p.reporter_id,p.target_kind,p.target_id,p.reason,p.details,p.status,p.created_at,
          a.nickname as reporter_nickname, b.nickname as target_nickname from public.reports p
          left join public.profiles a on a.id=p.reporter_id
          left join public.profiles b on p.target_kind='user' and b.id=p.target_id order by p.id desc limit 200) x));
    elsif method='POST' and r1='reports' and r3='resolve' then
      select * into rep from public.reports where id=r2::bigint for update;
      if rep.id is null then perform app.fail(404,'not_found','Report not found.'); end if;
      if rep.status<>'open' then perform app.fail(409,'resolved','Report already resolved.'); end if;
      if body->>'action' not in ('dismiss','suspend') or body->>'action' is null then perform app.fail(400,'invalid','Invalid action.'); end if;
      if body->>'action'='suspend' then
        if rep.target_kind<>'user' then perform app.fail(400,'invalid','Can only suspend users.'); end if;
        lim := coalesce((body->>'days')::int,7);
        if lim not between 1 and 365 then perform app.fail(400,'invalid','Days must be 1-365.'); end if;
        update public.profiles set suspended_until=now()+make_interval(days=>lim) where id=rep.target_id;
      end if;
      update public.reports set status='resolved', resolved_by=me.id, resolved_at=now() where id=rep.id;
      return '{"ok":true}';
    end if;
  end if;

  perform app.fail(404,'not_found','Not found.');
  return null;
end $$;
revoke all on function public.api(text,text,jsonb) from public;
grant execute on function public.api(text,text,jsonb) to anon, authenticated;
revoke all on function public.register_check(text,date) from public;
grant execute on function public.register_check(text,date) to anon, authenticated;
