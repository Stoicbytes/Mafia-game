-- Migration 001: the first version (anonymous sign-in). Kept for history; already applied.
-- =====================================================================
--  Mafia Night: Supabase schema
--  Run this whole file once in Supabase -> SQL Editor -> New query -> Run.
--
--  Big idea:
--   * Phones can only READ tables (and only the rows the RLS rules allow).
--   * Every WRITE goes through a server function (RPC) that checks
--     "are you the host?", "is the game in the right state?" etc.
--   * Roles live in their own table, so the public player list never
--     carries anyone's role.
--
--  Needs: Authentication -> Sign In / Providers -> "Allow anonymous sign-ins" ON.
-- =====================================================================

-- ---------- Tables ----------------------------------------------------

create table if not exists public.rooms (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique,
  host_user_id  uuid not null,
  status        text not null default 'lobby' check (status in ('lobby','playing','ended')),
  phase         text check (phase in ('night','day')),
  round         int  not null default 0,
  settings      jsonb not null,
  winner        text check (winner in ('mafia','village')),
  timer_ends_at timestamptz,
  created_at    timestamptz not null default now()
);

create table if not exists public.players (
  id          uuid primary key default gen_random_uuid(),
  room_id     uuid not null references public.rooms(id) on delete cascade,
  user_id     uuid not null,
  name        text not null check (char_length(name) between 1 and 20),
  is_alive    boolean not null default true,
  out_round   int,
  out_phase   text check (out_phase in ('night','day')),
  joined_at   timestamptz not null default now(),
  unique (room_id, user_id)
);

-- SECRET: who has which role. Only the player themself and the host can read a row.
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

-- ---------- Helper checks ---------------------------------------------
-- "security definer" = runs with the owner's rights, so these can look
-- at tables without tripping over the RLS rules below (avoids recursion).

create or replace function public.is_room_host(p_room uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from rooms where id = p_room and host_user_id = auth.uid());
$$;

create or replace function public.is_room_member(p_room uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from players where room_id = p_room and user_id = auth.uid());
$$;

-- Find a room by code, but only if the caller hosts it.
create or replace function public.host_room(p_code text) returns rooms
language plpgsql stable security definer set search_path = public as $$
declare r rooms;
begin
  select * into r from rooms where code = upper(p_code);
  if r.id is null then raise exception 'Room not found'; end if;
  if r.host_user_id <> auth.uid() then raise exception 'Only the host can do that'; end if;
  return r;
end $$;

create or replace function public.log_event(p_room uuid, p_message text) returns void
language sql security definer set search_path = public as $$
  insert into events(room_id, round, phase, message)
  select id, round, phase, p_message from rooms where id = p_room;
$$;

-- ---------- Row Level Security (who can READ what) --------------------

alter table public.rooms   enable row level security;
alter table public.players enable row level security;
alter table public.roles   enable row level security;
alter table public.events  enable row level security;

drop policy if exists rooms_read on public.rooms;
create policy rooms_read on public.rooms for select to authenticated
  using (host_user_id = auth.uid() or public.is_room_member(id));

drop policy if exists players_read on public.players;
create policy players_read on public.players for select to authenticated
  using (public.is_room_member(room_id) or public.is_room_host(room_id));

drop policy if exists roles_read on public.roles;
create policy roles_read on public.roles for select to authenticated
  using (
    public.is_room_host(room_id)
    or exists (select 1 from public.players p where p.id = roles.player_id and p.user_id = auth.uid())
  );

drop policy if exists events_read on public.events;
create policy events_read on public.events for select to authenticated
  using (public.is_room_member(room_id) or public.is_room_host(room_id));

-- No insert/update/delete policies: phones cannot write tables directly.
-- They call the functions below instead.

-- ---------- Lobby functions -------------------------------------------

create or replace function public.create_room(p_settings jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  chars constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  new_code text;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  loop
    new_code := '';
    for i in 1..4 loop
      new_code := new_code || substr(chars, 1 + floor(random() * length(chars))::int, 1);
    end loop;
    exit when not exists (select 1 from rooms where code = new_code);
  end loop;
  insert into rooms(code, host_user_id, settings) values (new_code, auth.uid(), p_settings);
  return new_code;
end $$;

create or replace function public.join_room(p_code text, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  r rooms;
  pid uuid;
  clean text := left(btrim(p_name), 20);
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if clean = '' then raise exception 'Please type your name'; end if;
  select * into r from rooms where code = upper(p_code);
  if r.id is null then raise exception 'Room not found. Check the code.'; end if;

  -- Rejoining from the same device: give back the same player.
  select id into pid from players where room_id = r.id and user_id = auth.uid();
  if pid is not null then return pid; end if;

  if r.status <> 'lobby' then raise exception 'This game has already started.'; end if;
  if exists (select 1 from players where room_id = r.id and lower(name) = lower(clean)) then
    raise exception 'Someone already has that name. Try another.';
  end if;
  insert into players(room_id, user_id, name) values (r.id, auth.uid(), clean) returning id into pid;
  return pid;
end $$;

create or replace function public.remove_player(p_code text, p_player uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r rooms := host_room(p_code);
begin
  delete from players where id = p_player and room_id = r.id;
end $$;

create or replace function public.update_settings(p_code text, p_settings jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare r rooms := host_room(p_code);
begin
  update rooms set settings = p_settings where id = r.id;
end $$;

-- ---------- Game functions (host only) --------------------------------

-- Deals roles ON THE SERVER, so no phone ever sees the full list.
create or replace function public.start_game(p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare
  r rooms := host_room(p_code);
  s jsonb := r.settings;
  n_mafia  int := (s->>'mafiaCount')::int;
  n_doctor int := case when (s->>'doctorOn')::boolean then (s->>'doctorCount')::int else 0 end;
  n_police int := case when (s->>'policeOn')::boolean then (s->>'policeCount')::int else 0 end;
  n_players int;
begin
  select count(*) into n_players from players where room_id = r.id;
  if n_players < 4 then raise exception 'Mafia needs at least 4 players'; end if;
  if n_mafia < 1 or n_mafia + n_doctor + n_police > n_players or n_mafia >= n_players - n_mafia then
    raise exception 'Role settings do not fit the number of players';
  end if;

  delete from roles where room_id = r.id;
  delete from events where room_id = r.id;
  update players set is_alive = true, out_round = null, out_phase = null where room_id = r.id;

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

  update rooms
     set status = 'playing', phase = 'night', round = 1, winner = null,
         timer_ends_at = case when (s->>'timersOn')::boolean
                              then now() + make_interval(secs => (s->>'nightSeconds')::int) end
   where id = r.id;
  perform log_event(r.id, 'Game started. Night 1 falls.');
end $$;

create or replace function public.set_phase(p_code text, p_phase text) returns void
language plpgsql security definer set search_path = public as $$
declare
  r rooms := host_room(p_code);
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
create or replace function public.set_alive(p_code text, p_player uuid, p_alive boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  r rooms := host_room(p_code);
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

create or replace function public.set_timer(p_code text, p_seconds int) returns void
language plpgsql security definer set search_path = public as $$
declare r rooms := host_room(p_code);
begin
  update rooms set timer_ends_at = case when p_seconds is null then null
                                        else now() + make_interval(secs => p_seconds) end
   where id = r.id;
end $$;

create or replace function public.end_game(p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare r rooms := host_room(p_code);
begin
  update rooms set status = 'ended', timer_ends_at = null where id = r.id;
  perform log_event(r.id, 'The host ended the game.');
end $$;

create or replace function public.back_to_lobby(p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare r rooms := host_room(p_code);
begin
  delete from roles where room_id = r.id;
  delete from events where room_id = r.id;
  update players set is_alive = true, out_round = null, out_phase = null where room_id = r.id;
  update rooms set status = 'lobby', phase = null, round = 0, winner = null, timer_ends_at = null
   where id = r.id;
end $$;

-- ---------- Reading secrets safely ------------------------------------

-- Your own role, plus the names of your fellow Mafia if you are Mafia.
create or replace function public.my_role(p_code text)
returns table (role text, fellow_mafia text[])
language sql stable security definer set search_path = public as $$
  select ro.role,
         case when ro.role = 'mafia' then
           array(select p2.name from roles r2 join players p2 on p2.id = r2.player_id
                  where r2.room_id = ro.room_id and r2.role = 'mafia' and p2.id <> me.id
                  order by p2.name)
         else '{}'::text[] end
    from rooms rm
    join players me on me.room_id = rm.id and me.user_id = auth.uid()
    join roles ro on ro.player_id = me.id
   where rm.code = upper(p_code);
$$;

-- Roles everyone may see: players who are out (if the reveal rule is on), or all at game over.
create or replace function public.revealed_roles(p_code text)
returns table (player_id uuid, role text)
language sql stable security definer set search_path = public as $$
  select p.id, ro.role
    from rooms rm
    join players p on p.room_id = rm.id
    join roles ro on ro.player_id = p.id
   where rm.code = upper(p_code)
     and (public.is_room_member(rm.id) or rm.host_user_id = auth.uid())
     and (rm.status = 'ended'
          or (not p.is_alive and coalesce((rm.settings->>'revealRoleOnOut')::boolean, true)));
$$;

-- Only signed-in users may call the functions.
revoke execute on all functions in schema public from public, anon;
grant  execute on all functions in schema public to authenticated;
grant  select on public.rooms, public.players, public.roles, public.events to authenticated;

-- ---------- Realtime --------------------------------------------------
-- Phones listen for changes on these tables (RLS still applies).
do $$
begin
  begin alter publication supabase_realtime add table public.rooms;   exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.players; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.events;  exception when duplicate_object then null; end;
end $$;

-- Internal helpers: only other server functions may call these, never phones.
revoke execute on function public.log_event(uuid, text) from authenticated;
revoke execute on function public.host_room(text) from authenticated;
