-- =====================================================================
--  Migration 003: before the game starts, the host can deal roles,
--  RESHUFFLE them, and set any player's role by hand.
--  Run once, after 002_no_auth.sql. Safe: changes functions and adds a column.
--
--  New flow:  lobby --Deal roles--> dealt --Reshuffle / Set role (any number of times)-->
--             dealt --Start night 1 (checks role counts)--> playing
--  Players see their role card as soon as roles are dealt, and it updates after every change.
-- =====================================================================

-- New status "dealt" and a counter that goes up on every role change.
alter table public.rooms drop constraint if exists rooms_status_check;
alter table public.rooms add constraint rooms_status_check
  check (status in ('lobby','dealt','playing','ended'));
alter table public.rooms add column if not exists deal_count int not null default 0;

-- If roles were dealt but the game hasn't started, throw the deal away (back to lobby).
create or replace function public.undo_deal(p_room uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from rooms where id = p_room and status = 'dealt') then
    delete from roles where room_id = p_room;
    update rooms set status = 'lobby' where id = p_room;
  end if;
end $$;

-- Everything one phone may see about a room, in one call (the app polls this).
-- Returns null if the code is wrong or this phone is not the host / a player here.
create or replace function public.get_room(p_secret text, p_code text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r rooms;
  h text := secret_hash(p_secret);
  me_id uuid;
  is_host boolean;
begin
  select * into r from rooms where code = upper(p_code);
  if r.id is null then return null; end if;
  is_host := (r.host_secret_hash = h);
  select id into me_id from players where room_id = r.id and secret_hash = h;
  if not is_host and me_id is null then return null; end if;

  return jsonb_build_object(
    'code', r.code, 'status', r.status, 'phase', r.phase, 'round', r.round,
    'settings', r.settings, 'winner', r.winner, 'timer_ends_at', r.timer_ends_at,
    'deal_count', r.deal_count,
    'you_are_host', is_host,
    'you_player_id', me_id,
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'name', p.name, 'is_alive', p.is_alive,
               'out_round', p.out_round, 'out_phase', p.out_phase,
               -- a role is public only when the player is out (and the host allows it) or the game is over
               'revealed_role', case when r.status = 'ended'
                                       or (not p.is_alive and coalesce((r.settings->>'revealRoleOnOut')::boolean, true))
                                     then ro.role end)
             order by p.joined_at)
        from players p left join roles ro on ro.player_id = p.id
       where p.room_id = r.id), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'round', e.round, 'phase', e.phase,
                                          'message', e.message, 'created_at', e.created_at) order by e.id)
        from events e where e.room_id = r.id), '[]'::jsonb)
  );
end $$;

create or replace function public.join_room(p_secret text, p_code text, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  r rooms;
  pid uuid;
  h text := secret_hash(p_secret);
  clean text := left(btrim(p_name), 20);
begin
  select * into r from rooms where code = upper(p_code);
  if r.id is null then raise exception 'Room not found. Check the code.'; end if;

  -- Same phone joining again (page refreshed, browser reopened): same player back.
  select id into pid from players where room_id = r.id and secret_hash = h;
  if pid is not null then return pid; end if;

  if clean = '' then raise exception 'Please type your name'; end if;
  if r.status = 'dealt' then raise exception 'The host has already dealt the roles. Ask them to go back to the lobby.'; end if;
  if r.status <> 'lobby' then raise exception 'This game has already started.'; end if;
  if exists (select 1 from players where room_id = r.id and lower(name) = lower(clean)) then
    raise exception 'Someone already has that name. Try another.';
  end if;
  insert into players(room_id, secret_hash, name) values (r.id, h, clean) returning id into pid;
  return pid;
end $$;

create or replace function public.remove_player(p_secret text, p_code text, p_player uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r rooms := host_room(p_secret, p_code);
begin
  delete from players where id = p_player and room_id = r.id;
  perform undo_deal(r.id);  -- the dealt roles no longer fit the players
end $$;

create or replace function public.update_settings(p_secret text, p_code text, p_settings jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare r rooms := host_room(p_secret, p_code);
begin
  update rooms set settings = p_settings where id = r.id;
  perform undo_deal(r.id);  -- new role numbers: the old deal is thrown away
end $$;

-- Deals (or reshuffles) roles ON THE SERVER, so no phone ever sees the full list.
-- The host can call this again and again before the game starts: each call is a new shuffle.
create or replace function public.deal_roles(p_secret text, p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare
  r rooms := host_room(p_secret, p_code);
  s jsonb := r.settings;
  n_mafia  int := (s->>'mafiaCount')::int;
  n_doctor int := case when (s->>'doctorOn')::boolean then (s->>'doctorCount')::int else 0 end;
  n_police int := case when (s->>'policeOn')::boolean then (s->>'policeCount')::int else 0 end;
  n_players int;
begin
  if r.status not in ('lobby', 'dealt') then raise exception 'The game has already started'; end if;
  select count(*) into n_players from players where room_id = r.id;
  if n_players < 4 then raise exception 'Mafia needs at least 4 players'; end if;
  if n_mafia < 1 or n_mafia + n_doctor + n_police > n_players or n_mafia >= n_players - n_mafia then
    raise exception 'Role settings do not fit the number of players';
  end if;

  delete from roles where room_id = r.id;

  -- Shuffle players randomly, then hand out roles by position in the shuffled list.
  insert into roles(player_id, room_id, role)
  select id, r.id,
         case
           when rn <= n_mafia                       then 'mafia'
           when rn <= n_mafia + n_doctor            then 'doctor'
           when rn <= n_mafia + n_doctor + n_police then 'police'
           else 'villager'
         end
  from (select id, row_number() over (order by random()) as rn
        from players where room_id = r.id) shuffled;

  update rooms set status = 'dealt', deal_count = deal_count + 1 where id = r.id;
end $$;

-- Host picks a role for one player by hand (after dealing, before the game starts).
create or replace function public.set_role(p_secret text, p_code text, p_player uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare r rooms := host_room(p_secret, p_code);
begin
  if r.status <> 'dealt' then raise exception 'Deal the roles first, then change them before the game starts'; end if;
  if p_role not in ('mafia','doctor','police','villager') then raise exception 'Unknown role'; end if;
  update roles set role = p_role where player_id = p_player and room_id = r.id;
  if not found then raise exception 'Player not found'; end if;
  update rooms set deal_count = deal_count + 1 where id = r.id;  -- phones reload their card
end $$;

-- Starts Night 1 with the roles already dealt (deals first if the host skipped that step).
create or replace function public.start_game(p_secret text, p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare
  r rooms := host_room(p_secret, p_code);
  s jsonb := r.settings;
  n_mafia int;
  n_rest  int;
begin
  if r.status = 'lobby' then
    perform deal_roles(p_secret, p_code);
  elsif r.status <> 'dealt' then
    raise exception 'The game has already started';
  end if;

  -- The host may have changed roles by hand: make sure the game still makes sense.
  select count(*) filter (where role = 'mafia'), count(*) filter (where role <> 'mafia')
    into n_mafia, n_rest from roles where room_id = r.id;
  if n_mafia < 1 then raise exception 'There must be at least 1 Mafia. Change a role or reshuffle.'; end if;
  if n_mafia >= n_rest then raise exception 'Too many Mafia: they would win straight away. Change a role or reshuffle.'; end if;

  delete from events where room_id = r.id;
  update players set is_alive = true, out_round = null, out_phase = null where room_id = r.id;
  update rooms
     set status = 'playing', phase = 'night', round = 1, winner = null,
         timer_ends_at = case when (s->>'timersOn')::boolean
                              then now() + make_interval(secs => (s->>'nightSeconds')::int) end
   where id = r.id;
  perform log_event(r.id, 'Game started. Night 1 falls.');
end $$;

-- Who may call what: the new host functions for phones; undo_deal stays internal.
revoke execute on function public.undo_deal(uuid) from public, anon, authenticated;
revoke execute on function public.deal_roles(text, text) from public;
revoke execute on function public.set_role(text, text, uuid, text) from public;
grant execute on function public.deal_roles(text, text) to anon, authenticated;
grant execute on function public.set_role(text, text, uuid, text) to anon, authenticated;
