-- Undo 20261129091410_missions.sql. NOT applied automatically: run by hand
-- only if missions are being removed. Drops mission data (progress, items,
-- rewards) but touches nothing that existed before missions.
drop function if exists public.admin_reset_player_mission(text, uuid, text, text);
drop function if exists public.admin_update_mission(text, text, boolean, int, int, text);
drop function if exists public.admin_mission_stats(text);
drop function if exists public.complete_mission(uuid, text, int, jsonb, text[]);
drop function if exists public.mission_transition(uuid, text, int, text, jsonb, text[], text[]);
drop function if exists public.player_game_state(uuid);
drop table if exists public.reward_transactions, public.player_area_unlocks, public.player_achievements,
  public.player_discoveries, public.player_inventory, public.player_progression, public.player_missions,
  public.achievements, public.items, public.missions;
