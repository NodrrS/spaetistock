-- Rechte abschließend festziehen und Aufräum-Jobs.

-- Niemand außer den unten genannten Ausnahmen darf Funktionen direkt aufrufen.
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;

-- RLS-Hilfen werden beim Lesen als „authenticated“ ausgeführt.
grant execute on function private.is_member(uuid), private.is_owner(uuid) to authenticated;

-- Die API der App.
grant execute on function
  public.apply_ops(uuid, jsonb, timestamptz, text, bigint),
  public.create_shop(text, text, text[]),
  public.create_invite(uuid),
  public.revoke_invite(uuid, text),
  public.open_invite(uuid),
  public.accept_invite(text, text),
  public.remove_member(uuid, uuid),
  public.leave_shop(uuid),
  public.rename_me(uuid, text),
  public.mark_seen(uuid, bigint),
  public.shop_snapshot(uuid, text[]),
  public.import_backup(uuid, jsonb),
  public.reset_shop(uuid, text[]),
  public.delete_shop(uuid, text),
  public.check_invite(text),
  public.ping()
to authenticated;

-- Ohne Anmeldung: nur Einladung prüfen (vor der anonymen Anmeldung) und der Keep-alive.
grant execute on function public.check_invite(text), public.ping() to anon;

-- ---------------------------------------------------------------------------------------
-- Aufräumen (pg_cron)
-- ---------------------------------------------------------------------------------------

create extension if not exists pg_cron;

-- Protokoll nach 90 Tagen löschen. Buchungen und Tagessummen bleiben; ein Handy, das
-- länger offline war, lädt einfach den ganzen Stand neu.
select cron.schedule(
  'spaetistock-activity-retention',
  '17 3 * * *',
  $$delete from public.activity where created_at < now() - interval '90 days'$$
);

-- Anonyme Konten ohne Mitgliedschaft (abgebrochener Beitritt, entferntes Mitglied) nach
-- einem Tag löschen.
select cron.schedule(
  'spaetistock-anonymous-cleanup',
  '37 3 * * *',
  $$delete from auth.users u
    where u.is_anonymous
      and u.created_at < now() - interval '1 day'
      and not exists (
        select 1 from public.members m where m.user_id = u.id and m.removed_at is null
      )$$
);

-- Abgelaufene und benutzte Einladungen nach 30 Tagen löschen.
select cron.schedule(
  'spaetistock-invite-cleanup',
  '47 3 * * *',
  $$delete from public.invites
    where (expires_at < now() - interval '30 days')
       or (revoked_at is not null and revoked_at < now() - interval '30 days')$$
);
