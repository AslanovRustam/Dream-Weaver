-- GenGO: миграции, которые по последней проверке ещё не применены на проде (sb.gen-go.ai).
-- Порядок важен: 0011 → 0012 → 0013 → 0014 → 0020 → 0021. Все идемпотентны (можно прогнать повторно).

-- ================= 0011_backfill_image_cost_usd.sql =================
-- Backfill $ cost for image generations that were logged with cost_usd = 0.
--
-- Until Sep 2026 the OpenAI-direct image routes stored token counts but no $
-- (OpenAI returns no price in the response). The app now prices tokens itself
-- (src/lib/openai-pricing.ts); this brings the historical ledger in line so
-- the admin «Расход» tab shows real spend for the last months too.
--
-- gpt-image-2.5 (sunburst / flare — and rows labelled with the old pricing
-- key "gpt-image-2", which were the same calls): input tokens (text + image)
-- $8 / 1M, output image tokens $30 / 1M.
--
-- Idempotent: only touches rows with cost_usd = 0 and some token count.

update public.generations
set cost_usd = round(
  ((coalesce(tokens_input_text, 0) + coalesce(tokens_input_image, 0)) * 8.0
    + coalesce(tokens_output, 0) * 30.0) / 1000000.0,
  6)
where coalesce(cost_usd, 0) = 0
  and coalesce(total_tokens, 0) > 0
  and (model in ('gpt-image-2', 'gpt-image-2.5-sunburst', 'gpt-image-2.5-flare')
       or model like 'gpt-image-2.5%');

-- Rows written by recordUsage for the flat-price image routes before this
-- change carry NO token counts at all (cost was hard-coded 0) — nothing to
-- price; they stay at 0 and are excluded by the total_tokens guard above.


-- ================= 0012_analytics_events.sql =================
-- First-party product analytics.
--
-- Why a table and not a third-party script: the `generations` ledger already
-- answers "what was generated and what did it cost", but it says nothing about
-- the part before a generation — which templates get opened and abandoned,
-- where guests drop off, whether the tour is finished. That needs client
-- events. Keeping them here means no third party, no data leaving the project,
-- and the events are joinable with the ledger in plain SQL.
--
-- What is deliberately NOT stored: IP address, user-agent string, full URLs
-- with query strings, and anything free-text from the user. The client sends a
-- name from a fixed allowlist plus a small bag of scalar props.

create table if not exists public.analytics_events (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  -- Event name from the allowlist in src/lib/analyticsEvents.ts.
  name text not null,
  -- Set when the request carried a valid session; null for guests.
  user_id uuid references auth.users (id) on delete set null,
  -- Random id kept in the browser, ONLY while analytics consent is on.
  anon_id text,
  -- Random id kept for one tab session, for funnel stitching.
  session_id text,
  -- Pathname only, never the query string.
  path text,
  -- Host of the referrer, not the full URL.
  referrer_host text,
  props jsonb not null default '{}'::jsonb
);

create index if not exists analytics_events_created_idx
  on public.analytics_events (created_at desc);
create index if not exists analytics_events_name_created_idx
  on public.analytics_events (name, created_at desc);
create index if not exists analytics_events_user_idx
  on public.analytics_events (user_id, created_at desc);

-- No client touches this table: writes go through /api/analytics (service role,
-- validated and rate-limited), reads through /api/admin/analytics.
alter table public.analytics_events enable row level security;
revoke all on public.analytics_events from anon, authenticated;
revoke all on sequence public.analytics_events_id_seq from anon, authenticated;

-- Retention. Called by the retention cron; keeps half a year by default.
create or replace function public.analytics_prune(p_days integer default 180)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  removed integer;
begin
  delete from public.analytics_events
  where created_at < now() - make_interval(days => greatest(p_days, 1));
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on function public.analytics_prune(integer) from public, anon, authenticated;
grant execute on function public.analytics_prune(integer) to service_role;


-- ================= 0013_backfill_llm_cost_usd.sql =================
-- Backfill $ cost for the rows 0011 did not cover.
--
-- 0011 priced the OpenAI image models only. Two more groups were logged with
-- token counts but cost_usd = 0, because token-side pricing
-- (src/lib/openai-pricing.ts) landed only on 2026-09-18:
--
--   1. gpt-4o-mini  — 24 rows. Priced from OpenAI's list: $0.15 / 1M input,
--      $0.60 / 1M output. Exact, same numbers the app now uses at write time.
--
--   2. gemini-nano  — 22 rows. These came through OpenRouter, which returned
--      `usage.cost` per call; the rows that have it average $18.13 / 1M tokens
--      (21 rows, 83 510 tokens, $1.5138). The 22 rows without it predate that
--      and carry no per-call price, so they are ESTIMATED at the same rate.
--      Estimate, not invoice — see the separate statement below if you would
--      rather leave them at zero.
--
-- Idempotent: only touches rows with cost_usd = 0 and a token count, so a
-- repeat run is a no-op. Rows with no tokens at all (client-crop, the
-- flat-price image routes before the change) stay at 0 — nothing to price.

-- 1. gpt-4o-mini — exact list pricing.
update public.generations
set cost_usd = round(
  (coalesce(tokens_input_text, 0) * 0.15 + coalesce(tokens_output, 0) * 0.60) / 1000000.0,
  6)
where coalesce(cost_usd, 0) = 0
  and coalesce(total_tokens, 0) > 0
  and (
    model like 'gpt-4o-mini%'
    or model like 'openai/gpt-4o-mini%'
    or model like 'gpt-5.4-mini%'
    or model like 'openai/gpt-5.4-mini%'
  );

-- 2. gemini-nano — rate derived from the rows OpenRouter did price.
--    Drop this statement if an estimated figure in the ledger is unacceptable;
--    it accounts for roughly $0.83 across 22 rows.
update public.generations
set cost_usd = round(coalesce(total_tokens, 0) * 18.13 / 1000000.0, 6)
where coalesce(cost_usd, 0) = 0
  and coalesce(total_tokens, 0) > 0
  and (model like 'gemini-nano%' or model like 'google/gemini%');


-- ================= 0014_analytics_events_cascade.sql =================
-- Deleting an account must take its analytics events with it.
--
-- 0012 created the reference with "on delete set null", which keeps the rows
-- and only forgets whose they were. That is not enough for an erasure request:
-- the events stay stitched together by anon_id, so the trail survives the
-- account. Cascade instead — the aggregate reports lose a few rows, which is
-- the right trade against holding data somebody asked us to delete.
--
-- Safe to run before or after 0012 has been applied; it only replaces the
-- constraint.

alter table public.analytics_events
  drop constraint if exists analytics_events_user_id_fkey;

alter table public.analytics_events
  add constraint analytics_events_user_id_fkey
  foreign key (user_id) references auth.users (id) on delete cascade;


-- ================= 0020_payments.sql =================
-- 0020 — оплата пакетов кредитов (крипта сейчас, карты позже — тот же контур).
--
-- payments: одна строка на попытку оплаты. Создаёт её сервер (service_role)
-- перед выставлением счёта у провайдера; статус двигает только webhook провайдера.
-- credit_payment(): начисляет кредиты РОВНО ОДИН РАЗ — повторный webhook, ретрай
-- провайдера или гонка двух запросов ничего не удвоят (строка блокируется FOR UPDATE,
-- credited_at — признак «уже начислено»).

create table if not exists public.payments (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references auth.users(id) on delete cascade,
  provider            text not null,                       -- 'nowpayments' | …
  package_id          text not null,
  credits             numeric(20,4) not null check (credits > 0),
  amount_usd          numeric(12,2) not null check (amount_usd > 0),
  -- created | pending | partially_paid | paid | failed | expired | refunded
  status              text not null default 'created',
  provider_status     text,
  provider_invoice_id text,
  provider_payment_id text,
  invoice_url         text,
  pay_currency        text,
  meta                jsonb not null default '{}'::jsonb,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  credited_at         timestamptz
);

create index if not exists payments_user_idx on public.payments (user_id, created_at desc);
create unique index if not exists payments_provider_invoice_uidx
  on public.payments (provider, provider_invoice_id) where provider_invoice_id is not null;

alter table public.payments enable row level security;

drop policy if exists payments_select_own on public.payments;
create policy payments_select_own on public.payments
  for select to authenticated using (auth.uid() = user_id);

-- Писать в payments может только сервер.
revoke insert, update, delete on public.payments from anon, authenticated;

create or replace function public.credit_payment(
  p_payment_id          uuid,
  p_provider_payment_id text  default null,
  p_meta                jsonb default '{}'::jsonb
) returns numeric
language plpgsql
security definer set search_path = public
as $$
declare
  v     public.payments%rowtype;
  v_bal numeric;
begin
  select * into v from public.payments where id = p_payment_id for update;
  if not found then
    raise exception 'payment not found' using errcode = 'P0002';
  end if;

  -- Уже начислено — тот же баланс, без второго начисления.
  if v.credited_at is not null then
    select credits_balance into v_bal from public.profiles where id = v.user_id;
    return v_bal;
  end if;

  update public.profiles
     set credits_balance = credits_balance + v.credits
   where id = v.user_id
   returning credits_balance into v_bal;
  if not found then
    raise exception 'user not found' using errcode = 'P0002';
  end if;

  insert into public.credit_transactions (user_id, delta, reason, meta)
  values (
    v.user_id, v.credits, 'purchase',
    jsonb_build_object('payment_id', v.id, 'provider', v.provider, 'package', v.package_id, 'amount_usd', v.amount_usd)
      || coalesce(p_meta, '{}'::jsonb)
  );

  update public.payments
     set status = 'paid',
         credited_at = now(),
         updated_at = now(),
         provider_payment_id = coalesce(p_provider_payment_id, provider_payment_id)
   where id = v.id;

  return v_bal;
end;
$$;

revoke all on function public.credit_payment(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.credit_payment(uuid, text, jsonb) to service_role;


-- ================= 0021_video_ad_jobs.sql =================
-- 0021 — задания на ИИ-клип раздела «Видеореклама».
--
-- Одна строка — один клип xAI Grok Imagine Video по баннеру. Создаёт её сервер
-- (service_role) до списания кредитов; статус двигает только сервер:
--   pending → saving → done   (клип забран к себе на FTP)
--   pending → failed          (кредиты возвращены, refunded_at)
-- Переходы — условным UPDATE … WHERE status = …: два одновременных опроса не
-- заберут клип дважды и не вернут кредиты дважды.

create table if not exists public.video_ad_jobs (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references auth.users(id) on delete cascade,
  card_id             uuid references public.generation_cards(id) on delete set null,
  title               text not null default '',
  image_url           text not null,
  prompt              text not null,
  model               text not null,
  quality             text not null,                        -- fast | max
  seconds             int not null check (seconds between 1 and 15),
  credits             numeric(20,4) not null check (credits >= 0),
  recipe              jsonb not null default '{}'::jsonb,    -- форматы, концовка, длина
  status              text not null default 'pending',       -- pending | saving | done | failed
  provider_request_id text,
  video_url           text,
  ftp_path            text,
  error               text,
  refunded_at         timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index if not exists video_ad_jobs_user_idx on public.video_ad_jobs (user_id, created_at desc);

alter table public.video_ad_jobs enable row level security;

drop policy if exists video_ad_jobs_select_own on public.video_ad_jobs;
create policy video_ad_jobs_select_own on public.video_ad_jobs
  for select to authenticated using (auth.uid() = user_id);

-- Писать может только сервер.
revoke insert, update, delete on public.video_ad_jobs from anon, authenticated;