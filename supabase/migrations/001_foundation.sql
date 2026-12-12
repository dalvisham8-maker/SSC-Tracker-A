-- =====================================================================
-- 001_foundation.sql
-- Schemas, shared enum, and generic helper functions used by later files.
--
-- SECURITY LAYOUT
--   public  : tables + the RPC functions the app is meant to call.
--   private : helper / trigger / notification functions. This schema is
--             NOT exposed through the Supabase API (PostgREST only exposes
--             `public`), so nothing in it can be called from the browser.
-- =====================================================================

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- Chapter stages, in order. Enum order matters: it is used to enforce
-- "one stage at a time" progression and the mastery gate.
create type public.chapter_stage as enum (
  'not_started',
  'theory_completed',
  'practice_completed',
  'first_test_completed',
  'corrections_completed',
  'revision_completed',
  'final_test_passed',
  'mastered'
);

-- Performance bands (spec section 5):
--   < 40  critical (RED) | 40-59.99 weak (AMBER) | 60-79.99 satisfactory (GREEN) | >= 80 strong
create or replace function public.score_band(p_pct numeric)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_pct is null then null
    when p_pct < 40 then 'critical'
    when p_pct < 60 then 'weak'
    when p_pct < 80 then 'satisfactory'
    else 'strong'
  end
$$;

-- Bumps updated_at and the optimistic-concurrency `version` on every update.
-- Offline sync (phase 6) compares `version` to detect conflicts.
create or replace function private.touch_row()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  new.version := old.version + 1;
  return new;
end
$$;

-- Names of columns whose value differs between two row images
-- (ignores the bookkeeping columns).
create or replace function private.changed_columns(p_old jsonb, p_new jsonb)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(n.key order by n.key), '{}')
  from jsonb_each(p_new) n
  where n.value is distinct from (p_old -> n.key)
    and n.key not in ('updated_at', 'version')
$$;

-- Generic guard: trigger arguments are column names that may never change.
create or replace function private.enforce_immutable()
returns trigger
language plpgsql
as $$
declare
  c text;
begin
  foreach c in array tg_argv loop
    if (to_jsonb(new) -> c) is distinct from (to_jsonb(old) -> c) then
      raise exception 'column "%" of % cannot be changed', c, tg_table_name
        using errcode = '42501';
    end if;
  end loop;
  return new;
end
$$;
