-- Missions, pirate ranks, inventory, achievements and area unlocks
-- (owner decision 2026-11-29, overriding BRIEF §14 for quests, inventory and
-- an in-game gold balance; no real money anywhere).
--
-- Additive only: new tables and functions, nothing existing is changed.
-- To undo, run supabase/20261129091410_missions.down.sql by hand.
--
-- Security model as before: RLS on, no policies, no grants for client roles;
-- functions are callable by the server role only. The server decides what a
-- gameplay event means (src/game/missions/engine.ts); these functions make
-- the resulting changes atomic, refuse stale writes (version check), never
-- duplicate items, and grant each reward exactly once (reward ledger with a
-- unique key).

create table public.missions (
  id text primary key check (id ~ '^[a-z0-9_]{3,40}$'),
  slug text not null unique,
  title text not null,
  description text not null,
  difficulty text not null check (difficulty in ('Beginner', 'Intermediate', 'Hard')),
  definition_version int not null default 1,
  -- Adjustable by admins: {"xp": int, "gold": int, "achievements": [..], "areas": [..], "discoveries": [..]}
  configuration jsonb not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(configuration) = 'object'),
  check ((configuration->>'xp')::int between 0 and 100000),
  check ((configuration->>'gold')::int between 0 and 100000)
);

create table public.items (
  id text primary key check (id ~ '^[a-z0-9_]{3,40}$'),
  name text not null,
  description text not null,
  category text not null check (category in ('mission', 'collectible', 'key', 'artefact', 'cosmetic', 'consumable')),
  rarity text not null check (rarity in ('common', 'uncommon', 'rare', 'epic', 'legendary')),
  stackable boolean not null default false,
  mission_id text references public.missions on delete set null,
  metadata jsonb not null default '{}'::jsonb
);

create table public.achievements (
  id text primary key check (id ~ '^[a-z0-9_]{3,40}$'),
  name text not null,
  description text not null,
  icon text not null
);

create table public.player_missions (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players on delete cascade,
  mission_id text not null references public.missions on delete cascade,
  status text not null check (status in ('ACTIVE', 'COMPLETED')),
  current_objective_id text,
  progress jsonb not null default '{}'::jsonb check (jsonb_typeof(progress) = 'object'),
  version int not null default 0 check (version >= 0),
  accepted_at timestamptz not null default now(),
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (player_id, mission_id),
  check ((status = 'COMPLETED') = (completed_at is not null))
);
create index player_missions_mission_status_idx on public.player_missions (mission_id, status);

create table public.player_progression (
  player_id uuid primary key references public.players on delete cascade,
  total_xp int not null default 0 check (total_xp >= 0),
  gold_balance int not null default 0 check (gold_balance >= 0),
  updated_at timestamptz not null default now()
);

-- Everything a player holds. Non-stackable items have quantity 1 and the
-- primary key stops duplicates.
create table public.player_inventory (
  player_id uuid not null references public.players on delete cascade,
  item_id text not null references public.items on delete cascade,
  quantity int not null default 1 check (quantity > 0),
  acquired_at timestamptz not null default now(),
  primary key (player_id, item_id)
);

-- Permanent record of artefacts found (kept after mission items are handed in).
create table public.player_discoveries (
  player_id uuid not null references public.players on delete cascade,
  item_id text not null references public.items on delete cascade,
  source_mission_id text references public.missions on delete set null,
  discovered_at timestamptz not null default now(),
  primary key (player_id, item_id)
);

create table public.player_achievements (
  player_id uuid not null references public.players on delete cascade,
  achievement_id text not null references public.achievements on delete cascade,
  unlocked_at timestamptz not null default now(),
  primary key (player_id, achievement_id)
);

create table public.player_area_unlocks (
  player_id uuid not null references public.players on delete cascade,
  area_id text not null check (area_id ~ '^[a-z0-9-]{2,40}$'),
  source_mission_id text references public.missions on delete set null,
  unlocked_at timestamptz not null default now(),
  primary key (player_id, area_id)
);

-- The reward ledger: one row per reward ever granted. The unique key makes
-- a second grant for the same source impossible, whatever the client does.
create table public.reward_transactions (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players on delete cascade,
  source_type text not null check (source_type in ('mission')),
  source_id text not null,
  xp_amount int not null check (xp_amount >= 0),
  gold_amount int not null check (gold_amount >= 0),
  idempotency_key text not null unique,
  created_at timestamptz not null default now(),
  unique (player_id, source_type, source_id)
);

do $$
declare t text;
begin
  foreach t in array array['missions', 'items', 'achievements', 'player_missions', 'player_progression',
    'player_inventory', 'player_discoveries', 'player_achievements', 'player_area_unlocks', 'reward_transactions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end;
$$;

-- Catalogue for the first mission (matches src/game/items.ts and src/game/missions/definitions.ts).
insert into public.missions (id, slug, title, description, difficulty, configuration) values (
  'mission_001', 'captains-missing-compass', 'The Captain''s Missing Compass',
  'The captain''s legendary compass has vanished. Without it the ship cannot sail. Prove yourself by getting it back.',
  'Beginner',
  '{"xp": 250, "gold": 100, "achievements": ["compass_finder"], "areas": ["secret-deck"], "discoveries": ["legendary_compass"]}'
);
insert into public.items (id, name, description, category, rarity, stackable, mission_id) values
  ('storage_key', 'Storage Room Key', 'A small brass key, worn smooth. It opens the storage room in the cargo hold.', 'key', 'uncommon', false, 'mission_001'),
  ('legendary_compass', 'Legendary Compass', 'The captain''s compass. Its needle never points north: it points to whatever you seek most.', 'artefact', 'legendary', false, 'mission_001');
insert into public.achievements (id, name, description, icon) values
  ('compass_finder', 'Compass Finder', 'Recovered the captain''s legendary compass.', '/game/mission/achievement_compass.png');

-- Everything the game needs about one player, in one round trip.
create function public.player_game_state(p_player_id uuid)
returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'progression', coalesce(
      (select jsonb_build_object('xp', total_xp, 'gold', gold_balance) from public.player_progression where player_id = p_player_id),
      jsonb_build_object('xp', 0, 'gold', 0)),
    'missions', coalesce((select jsonb_agg(jsonb_build_object(
        'mission_id', mission_id, 'status', status, 'objective', current_objective_id,
        'progress', progress, 'version', version, 'accepted_at', accepted_at, 'completed_at', completed_at))
      from public.player_missions where player_id = p_player_id), '[]'::jsonb),
    'catalogue', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'is_active', is_active, 'configuration', configuration))
      from public.missions), '[]'::jsonb),
    'inventory', coalesce((select jsonb_agg(jsonb_build_object('item_id', item_id, 'quantity', quantity) order by acquired_at)
      from public.player_inventory where player_id = p_player_id), '[]'::jsonb),
    'discoveries', coalesce((select jsonb_agg(item_id order by discovered_at)
      from public.player_discoveries where player_id = p_player_id), '[]'::jsonb),
    'achievements', coalesce((select jsonb_agg(achievement_id order by unlocked_at)
      from public.player_achievements where player_id = p_player_id), '[]'::jsonb),
    'areas', coalesce((select jsonb_agg(area_id order by unlocked_at)
      from public.player_area_unlocks where player_id = p_player_id), '[]'::jsonb)
  )
$$;

-- Saves one step of a mission. p_expected_version = -1 starts the mission.
-- Returns 'OK' | 'CONFLICT' (another tab or request got there first) |
-- 'MISSING_ITEM' | 'INACTIVE' (mission switched off, when starting).
create function public.mission_transition(
  p_player_id uuid,
  p_mission_id text,
  p_expected_version int,
  p_objective text,
  p_progress jsonb,
  p_gives text[],
  p_takes text[]
)
returns text
language plpgsql volatile set search_path = '' as $$
declare
  v_row public.player_missions%rowtype;
  v_item text;
begin
  if p_expected_version = -1 then
    if not exists (select 1 from public.missions where id = p_mission_id and is_active) then return 'INACTIVE'; end if;
    insert into public.player_missions (player_id, mission_id, status, current_objective_id, progress, version)
      values (p_player_id, p_mission_id, 'ACTIVE', p_objective, p_progress, 1)
      on conflict (player_id, mission_id) do nothing;
    if not found then return 'CONFLICT'; end if;
    return 'OK';
  end if;

  select * into v_row from public.player_missions
    where player_id = p_player_id and mission_id = p_mission_id for update;
  if not found or v_row.status <> 'ACTIVE' or v_row.version <> p_expected_version then return 'CONFLICT'; end if;

  begin
    foreach v_item in array coalesce(p_takes, array[]::text[]) loop
      delete from public.player_inventory where player_id = p_player_id and item_id = v_item;
      if not found then raise exception 'missing item' using errcode = 'P0001'; end if;
    end loop;
  exception when sqlstate 'P0001' then
    return 'MISSING_ITEM';
  end;
  foreach v_item in array coalesce(p_gives, array[]::text[]) loop
    insert into public.player_inventory (player_id, item_id) values (p_player_id, v_item)
      on conflict (player_id, item_id) do nothing;
  end loop;

  update public.player_missions
    set current_objective_id = p_objective, progress = p_progress, version = version + 1, updated_at = now()
    where id = v_row.id;
  return 'OK';
end;
$$;

-- Finishes a mission and grants its rewards in one transaction. Rewards come
-- from the missions table (never from the request) and are written to the
-- ledger first: if this player was ever rewarded for this mission before
-- (a retry, a second tab, or a support reset) nothing is granted twice.
-- Returns {status: 'OK'|'ALREADY'|'CONFLICT'|'MISSING_ITEM', xp_before, xp_after, gold_after, granted}.
create function public.complete_mission(
  p_player_id uuid,
  p_mission_id text,
  p_expected_version int,
  p_progress jsonb,
  p_takes text[]
)
returns jsonb
language plpgsql volatile set search_path = '' as $$
declare
  v_row public.player_missions%rowtype;
  v_cfg jsonb;
  v_item text;
  v_xp int;
  v_gold int;
  v_before int;
  v_granted boolean := false;
begin
  select coalesce(total_xp, 0) into v_before from public.player_progression where player_id = p_player_id;
  v_before := coalesce(v_before, 0);

  select * into v_row from public.player_missions
    where player_id = p_player_id and mission_id = p_mission_id for update;
  if not found then return jsonb_build_object('status', 'CONFLICT'); end if;
  if v_row.status = 'COMPLETED' then
    return jsonb_build_object('status', 'ALREADY', 'xp_before', v_before, 'xp_after', v_before,
      'gold_after', coalesce((select gold_balance from public.player_progression where player_id = p_player_id), 0), 'granted', false);
  end if;
  if v_row.version <> p_expected_version then return jsonb_build_object('status', 'CONFLICT'); end if;

  select configuration into v_cfg from public.missions where id = p_mission_id;
  v_xp := greatest(coalesce((v_cfg->>'xp')::int, 0), 0);
  v_gold := greatest(coalesce((v_cfg->>'gold')::int, 0), 0);

  begin
    foreach v_item in array coalesce(p_takes, array[]::text[]) loop
      delete from public.player_inventory where player_id = p_player_id and item_id = v_item;
      if not found then raise exception 'missing item' using errcode = 'P0001'; end if;
    end loop;
  exception when sqlstate 'P0001' then
    return jsonb_build_object('status', 'MISSING_ITEM');
  end;

  insert into public.reward_transactions (player_id, source_type, source_id, xp_amount, gold_amount, idempotency_key)
    values (p_player_id, 'mission', p_mission_id, v_xp, v_gold, 'mission:' || p_mission_id || ':' || p_player_id)
    on conflict do nothing;
  v_granted := found;

  if v_granted then
    insert into public.player_progression (player_id, total_xp, gold_balance) values (p_player_id, v_xp, v_gold)
      on conflict (player_id) do update
        set total_xp = public.player_progression.total_xp + excluded.total_xp,
            gold_balance = public.player_progression.gold_balance + excluded.gold_balance,
            updated_at = now();
  end if;

  insert into public.player_achievements (player_id, achievement_id)
    select p_player_id, a from jsonb_array_elements_text(coalesce(v_cfg->'achievements', '[]')) a
    where exists (select 1 from public.achievements where id = a)
    on conflict do nothing;
  insert into public.player_area_unlocks (player_id, area_id, source_mission_id)
    select p_player_id, a, p_mission_id from jsonb_array_elements_text(coalesce(v_cfg->'areas', '[]')) a
    on conflict do nothing;
  insert into public.player_discoveries (player_id, item_id, source_mission_id)
    select p_player_id, d, p_mission_id from jsonb_array_elements_text(coalesce(v_cfg->'discoveries', '[]')) d
    where exists (select 1 from public.items where id = d)
    on conflict do nothing;

  update public.player_missions
    set status = 'COMPLETED', current_objective_id = null, progress = p_progress,
        version = version + 1, completed_at = now(), updated_at = now()
    where id = v_row.id;

  return jsonb_build_object('status', 'OK', 'xp_before', v_before,
    'xp_after', (select total_xp from public.player_progression where player_id = p_player_id),
    'gold_after', (select gold_balance from public.player_progression where player_id = p_player_id),
    'granted', v_granted);
end;
$$;

-- Admin: how each mission is going on this ship.
create function public.admin_mission_stats(p_ship_id text)
returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id, 'title', m.title, 'is_active', m.is_active, 'configuration', m.configuration,
    'accepted', (select count(*) from public.player_missions pm join public.players p on p.id = pm.player_id
                 where pm.mission_id = m.id and p.ship_id = p_ship_id),
    'completed', (select count(*) from public.player_missions pm join public.players p on p.id = pm.player_id
                  where pm.mission_id = m.id and p.ship_id = p_ship_id and pm.status = 'COMPLETED'),
    'avg_seconds', (select round(avg(extract(epoch from pm.completed_at - pm.accepted_at)))
                    from public.player_missions pm join public.players p on p.id = pm.player_id
                    where pm.mission_id = m.id and p.ship_id = p_ship_id and pm.status = 'COMPLETED'),
    'in_progress_by_objective', coalesce((select jsonb_object_agg(o, n) from (
        select pm.current_objective_id o, count(*) n from public.player_missions pm
        join public.players p on p.id = pm.player_id
        where pm.mission_id = m.id and p.ship_id = p_ship_id and pm.status = 'ACTIVE'
        group by pm.current_objective_id) s), '{}'::jsonb)
  ) order by m.id), '[]'::jsonb)
  from public.missions m
$$;

-- Admin: switch a mission on or off and adjust its XP and gold.
create function public.admin_update_mission(p_ship_id text, p_mission_id text, p_active boolean, p_xp int, p_gold int, p_actor text)
returns boolean
language plpgsql volatile set search_path = '' as $$
begin
  if p_xp not between 0 and 100000 or p_gold not between 0 and 100000 then
    raise exception 'admin_update_mission: reward out of range' using errcode = '22023';
  end if;
  update public.missions
    set is_active = p_active,
        configuration = configuration || jsonb_build_object('xp', p_xp, 'gold', p_gold),
        updated_at = now()
    where id = p_mission_id;
  if not found then return false; end if;
  insert into public.admin_audit (ship_id, actor_email, action, target)
    values (p_ship_id, p_actor, 'mission_update', p_mission_id || ' active=' || p_active || ' xp=' || p_xp || ' gold=' || p_gold);
  return true;
end;
$$;

-- Admin: restart one player's mission (support or testing). Clears progress
-- and that mission's items. Rewards already granted stay, and the ledger
-- stops them being granted again.
create function public.admin_reset_player_mission(p_ship_id text, p_player_id uuid, p_mission_id text, p_actor text)
returns boolean
language plpgsql volatile set search_path = '' as $$
declare v_username text;
begin
  select username into v_username from public.players where id = p_player_id and ship_id = p_ship_id;
  if not found then return false; end if;
  delete from public.player_missions where player_id = p_player_id and mission_id = p_mission_id;
  delete from public.player_inventory where player_id = p_player_id
    and item_id in (select id from public.items where mission_id = p_mission_id);
  insert into public.admin_audit (ship_id, actor_email, action, target)
    values (p_ship_id, p_actor, 'mission_reset', v_username || ' ' || p_mission_id);
  return true;
end;
$$;

do $$
declare fn text;
begin
  foreach fn in array array[
    'public.player_game_state(uuid)',
    'public.mission_transition(uuid, text, int, text, jsonb, text[], text[])',
    'public.complete_mission(uuid, text, int, jsonb, text[])',
    'public.admin_mission_stats(text)',
    'public.admin_update_mission(text, text, boolean, int, int, text)',
    'public.admin_reset_player_mission(text, uuid, text, text)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', fn);
    execute format('grant execute on function %s to service_role', fn);
  end loop;
end;
$$;
