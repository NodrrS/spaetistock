-- Testversion und neue Paketgrenzen.
--
--   Testversion  7 Tage ab Anlage des Ladens, volles Premium (Auswertung, Inhaber + 3)
--   Free         danach: nur der Inhaber, keine Subkonten
--   Premium      premium_until, vom Betreiber gesetzt: Inhaber + 3 und Auswertung
--
-- Die Testversion hat ein eigenes Datum statt premium_until: So bleibt „bezahlt bis“ ein
-- Datum, das nur der Betreiber setzt, und die App kann „Testversion“ statt „Premium“ zeigen.

alter table public.shops add column trial_until date;

-- Premium-Rechte gelten bei bezahltem Premium oder während der Testversion.
create or replace function private.premium_active(s public.shops)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(s.premium_until >= (now() at time zone s.timezone)::date, false)
    or coalesce(s.trial_until >= (now() at time zone s.timezone)::date, false)
$$;

-- Subkonten (ohne Inhaber), die schreiben dürfen: Free 0, Premium/Testversion 3, sonst die
-- Ausnahme. Muss zu FREE_MEMBER_LIMIT / PREMIUM_MEMBER_LIMIT in lib/planRules.ts passen.
create or replace function private.member_limit(s public.shops)
returns int
language sql
stable
set search_path = ''
as $$
  select coalesce(
    s.member_limit_override,
    case when private.premium_active(s) then 3 else 0 end
  )
$$;

create or replace function private.shop_json(s public.shops)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', s.id,
    'name', s.name,
    'timezone', s.timezone,
    'premiumUntil', to_char(s.premium_until, 'YYYY-MM-DD'),
    'trialUntil', to_char(s.trial_until, 'YYYY-MM-DD'),
    'complimentary', s.complimentary,
    'memberLimitOverride', s.member_limit_override,
    'createdAt', private.iso(s.created_at)
  ))
$$;

-- Wie bisher, dazu die Testversion: gilt bis einschließlich heute + 7 im Kalender des Ladens,
-- also sieben volle Tage auch bei Anlage am späten Abend.
create or replace function public.create_shop(p_name text, p_display_name text, p_suppliers text[] default '{}')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_shop public.shops;
  v_member public.members;
begin
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'owner_account_required';
  end if;
  if exists (select 1 from public.members where user_id = v_user and removed_at is null) then
    raise exception 'already_member';
  end if;

  insert into public.shops (name) values (btrim(p_name)) returning * into v_shop;
  update public.shops set trial_until = (now() at time zone v_shop.timezone)::date + 7
  where id = v_shop.id
  returning * into v_shop;
  insert into public.members (shop_id, user_id, role, display_name, slot)
  values (v_shop.id, v_user, 'owner', btrim(p_display_name), 0)
  returning * into v_member;
  perform private.touch_suppliers(v_shop.id, p_suppliers, now());
  perform private.emit(
    v_shop.id, v_member, null, null, 'shop.created', 'shop', v_shop.id::text,
    jsonb_build_object('name', v_shop.name), null, false, false
  );
  return jsonb_build_object('shopId', v_shop.id, 'memberId', v_member.id);
end
$$;
