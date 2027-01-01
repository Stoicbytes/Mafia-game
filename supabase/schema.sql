-- =====================================================================
--  Mafia Night: Supabase schema (no sign-in version)
--  Fresh install: run this whole file once in Supabase -> SQL Editor.
--  Upgrading from the first version: run migrations/002_no_auth.sql instead.
--
--  Big idea:
--   * Nobody signs in. Each phone makes a long random SECRET once and keeps it
--     in the browser (localStorage). That secret is the phone's identity.
--   * The database only stores a SHA-256 HASH of each secret, never the secret.
--   * Phones can't read or write any table directly. They call functions (RPCs)
--     and pass their secret; each function checks "are you the host?" or
--     "are you a player in this room?" before it returns or changes anything.
--   * Roles live in their own table, and only my_role / host_roles hand them out.
-- =====================================================================

-- ---------- Tables ----------------------------------------------------

create table if not exists public.rooms (
  id               uuid primary key default gen_random_uuid(),
  code             text not null unique,
  host_secret_hash text not null,          -- hash of the host phone's secret
  -- lobby -> dealt (roles handed out, host may reshuffle) -> playing -> ended
  status           text not null default 'lobby' check (status in ('lobby','dealt','playing','ended')),
  phase            text check (phase in ('night','day')),
  round            int  not null default 0,
  settings         jsonb not null,
  winner           text check (winner in ('mafia','village')),
  timer_ends_at    timestamptz,
  deal_count       int not null default 0,    -- +1 on every deal/reshuffle, so phones know to reload their role
  created_at       timestamptz not null default now()
);

create table if not exists public.players (
  id          uuid primary key default gen_random_uuid(),
  room_id     uuid not null references public.rooms(id) on delete cascade,
  secret_hash text not null,               -- hash of this player's phone secret
  name        text not null check (char_length(name) between 1 and 20),
  is_alive    boolean not null default true,
  out_round   int,
  out_phase   text check (out_phase in ('night','day')),
  joined_at   timestamptz not null default now(),
  unique (room_id, secret_hash)            -- one player per phone per room
);

-- SECRET: who has which role. Only my_role (your own) and host_roles (host) read it.
create table if not exists public.roles (
  player_id uuid primary key references public.players(id) on delete cascade,
  room_id   uuid not null references public.rooms(id) on delete cascade,
  role      text not null check (role in ('mafia','doctor','police','villager'))
);

-- The public story: "Night 2: Arun is out".
create table if not exists public.events (
  id         bigint generated always as identity primary key,
  room_id    uuid not null references public.rooms(id) on delete cascade,
  round      int not null,
  phase      text,
  message    text not null,
  created_at timestamptz not null default now()
);

create index if not exists players_room_idx on public.players(room_id);
create index if not exists roles_room_idx   on public.roles(room_id);
create index if not exists events_room_idx  on public.events(room_id);

-- Lock every table: RLS on with NO policies, and no table rights for phones.
-- The only way in is through the functions below.
alter table public.rooms   enable row level security;
alter table public.players enable row level security;
alter table public.roles   enable row level security;
alter table public.events  enable row level security;
revoke all on public.rooms, public.players, public.roles, public.events from anon, authenticated;

-- ---------- Internal helpers (phones can't call these) ----------------
-- "security definer" = runs with the owner's rights, so it can read the locked tables.

-- Turns a phone secret into the hash we store. Rejects short/made-up secrets.
create or replace function public.secret_hash(p_secret text) returns text
language plpgsql immutable set search_path = public as $$
begin
  if p_secret is null or length(p_secret) < 32 then
    raise exception 'Bad device id';
  end if;
  return encode(sha256(convert_to(p_secret, 'UTF8')), 'hex');
end $$;

-- The room for this code, but only if this secret belongs to its host.
create or replace function public.host_room(p_secret text, p_code text) returns rooms
language plpgsql stable security definer set search_path = public as $$
declare r rooms;
begin
  select * into r from rooms where code = upper(p_code);
  if r.id is null then raise exception 'Room not found'; end if;
  if r.host_secret_hash <> secret_hash(p_secret) then raise exception 'Only the host can do that'; end if;
  return r;
end $$;

create or replace function public.log_event(p_room uuid, p_message text) returns void
language sql security definer set search_path = public as $$
  insert into events(room_id, round, phase, message)
  select id, round, phase, p_message from rooms where id = p_room;
$$;

-- If roles were dealt but the game hasn't started, throw the deal away (back to lobby).
create or replace function public.undo_deal(p_room uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from rooms where id = p_room and status = 'dealt') then
    delete from roles where room_id = p_room;
    update rooms set status = 'lobby' where id = p_room;
  end if;
end $$;

-- ---------- Reading (everyone in the room) ----------------------------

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

-- Your own role, plus the names of your fellow Mafia if you are Mafia.
create or replace function public.my_role(p_secret text, p_code text)
returns table (role text, fellow_mafia text[])
language sql stable security definer set search_path = public as $$
  select ro.role,
         case when ro.role = 'mafia' then
           array(select p2.name from roles r2 join players p2 on p2.id = r2.player_id
                  where r2.room_id = ro.room_id and r2.role = 'mafia' and p2.id <> me.id
                  order by p2.name)
         else '{}'::text[] end
    from rooms rm
    join players me on me.room_id = rm.id and me.secret_hash = secret_hash(p_secret)
    join roles ro on ro.player_id = me.id
   where rm.code = upper(p_code);
$$;

-- Host only: every player's role.
create or replace function public.host_roles(p_secret text, p_code text)
returns table (player_id uuid, role text)
language plpgsql stable security definer set search_path = public as $$
declare r rooms := host_room(p_secret, p_code);
begin
  return query select ro.player_id, ro.role from roles ro where ro.room_id = r.id;
end $$;

-- ---------- Lobby -----------------------------------------------------

create or replace function public.create_room(p_secret text, p_settings jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  chars constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';  -- no O/0, I/1, L
  new_code text;
begin
  loop
    new_code := '';
    for i in 1..4 loop
      new_code := new_code || substr(chars, 1 + floor(random() * length(chars))::int, 1);
    end loop;
    exit when not exists (select 1 from rooms where code = new_code);
  end loop;
  insert into rooms(code, host_secret_hash, settings) values (new_code, secret_hash(p_secret), p_settings);
  return new_code;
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

-- ---------- Game (host only) ------------------------------------------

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

create or replace function public.set_phase(p_secret text, p_code text, p_phase text) returns void
language plpgsql security definer set search_path = public as $$
declare
  r rooms := host_room(p_secret, p_code);
  secs int := case when p_phase = 'night' then (r.settings->>'nightSeconds')::int
                   else (r.settings->>'daySeconds')::int end;
begin
  if r.status <> 'playing' then raise exception 'The game is not running'; end if;
  update rooms
     set phase = p_phase,
         round = case when p_phase = 'night' then round + 1 else round end,
         timer_ends_at = case when (r.settings->>'timersOn')::boolean
                              then now() + make_interval(secs => secs) end
   where id = r.id;
  perform log_event(r.id, case when p_phase = 'night'
                               then 'Night ' || (r.round + 1) || ' falls.'
                               else 'Day ' || r.round || ' begins.' end);
end $$;

-- Host marks someone out (or brings them back), then the win check runs.
create or replace function public.set_alive(p_secret text, p_code text, p_player uuid, p_alive boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  r rooms := host_room(p_secret, p_code);
  pname text;
  mafia_alive int;
  village_alive int;
begin
  if r.status = 'lobby' then raise exception 'The game has not started'; end if;
  update players
     set is_alive = p_alive,
         out_round = case when p_alive then null else r.round end,
         out_phase = case when p_alive then null else r.phase end
   where id = p_player and room_id = r.id
  returning name into pname;
  if pname is null then raise exception 'Player not found'; end if;
  perform log_event(r.id, case when p_alive then pname || ' is back in (host undo).'
                               else pname || ' is out.' end);

  -- Win check: Village wins with 0 Mafia; Mafia wins when Mafia >= everyone else.
  select count(*) filter (where ro.role = 'mafia'),
         count(*) filter (where ro.role <> 'mafia')
    into mafia_alive, village_alive
    from players p join roles ro on ro.player_id = p.id
   where p.room_id = r.id and p.is_alive;

  if mafia_alive = 0 or mafia_alive >= village_alive then
    update rooms set status = 'ended', timer_ends_at = null,
                     winner = case when mafia_alive = 0 then 'village' else 'mafia' end
     where id = r.id;
    perform log_event(r.id, case when mafia_alive = 0 then 'The village caught every Mafia!'
                                 else 'The Mafia take over the village!' end);
  elsif r.status = 'ended' then
    update rooms set status = 'playing', winner = null where id = r.id; -- undo revived the game
  end if;
end $$;

create or replace function public.set_timer(p_secret text, p_code text, p_seconds int) returns void
language plpgsql security definer set search_path = public as $$
declare r rooms := host_room(p_secret, p_code);
begin
  update rooms set timer_ends_at = case when p_seconds is null then null
                                        else now() + make_interval(secs => p_seconds) end
   where id = r.id;
end $$;

create or replace function public.end_game(p_secret text, p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare r rooms := host_room(p_secret, p_code);
begin
  update rooms set status = 'ended', timer_ends_at = null where id = r.id;
  perform log_event(r.id, 'The host ended the game.');
end $$;

create or replace function public.back_to_lobby(p_secret text, p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare r rooms := host_room(p_secret, p_code);
begin
  delete from roles where room_id = r.id;
  delete from events where room_id = r.id;
  update players set is_alive = true, out_round = null, out_phase = null where room_id = r.id;
  update rooms set status = 'lobby', phase = null, round = 0, winner = null, timer_ends_at = null
   where id = r.id;
end $$;

-- ---------- Who may call what -----------------------------------------
-- Phones use the "anon" role (no sign-in). They may call ONLY the game functions.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.get_room(text, text),
  public.my_role(text, text),
  public.host_roles(text, text),
  public.create_room(text, jsonb),
  public.join_room(text, text, text),
  public.remove_player(text, text, uuid),
  public.update_settings(text, text, jsonb),
  public.deal_roles(text, text),
  public.set_role(text, text, uuid, text),
  public.start_game(text, text),
  public.set_phase(text, text, text),
  public.set_alive(text, text, uuid, boolean),
  public.set_timer(text, text, int),
  public.end_game(text, text),
  public.back_to_lobby(text, text)
to anon, authenticated;
