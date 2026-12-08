-- Tests für Mandantentrennung, Team-Limits und Bestandslogik.
-- Ausführen: npx supabase start && npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(52);

-- ---------------------------------------------------------------------------------------
-- Hilfen: Konten anlegen, als Konto handeln
-- ---------------------------------------------------------------------------------------

insert into auth.users (id, email, is_anonymous) values
  ('00000000-0000-0000-0000-00000000000a', 'inhaber@example.com', false),
  ('00000000-0000-0000-0000-00000000000b', null, true),
  ('00000000-0000-0000-0000-00000000000c', null, true),
  ('00000000-0000-0000-0000-00000000000d', 'fremd@example.com', false),
  ('00000000-0000-0000-0000-00000000000e', null, true);

create function pg_temp.act_as(p_user uuid, p_anon boolean default false)
returns void
language plpgsql
as $$
begin
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', p_anon)::text,
    true
  );
  perform set_config('role', 'authenticated', true);
end
$$;

-- Eine Operation als JSON-Array für apply_ops.
create function pg_temp.op(p_id text, p_kind text, p_body jsonb default '{}')
returns jsonb
language sql
as $$
  select jsonb_build_array(
    jsonb_build_object('opId', p_id, 'kind', p_kind, 'v', 1, 'clientAt', now()) || p_body
  )
$$;

grant execute on function pg_temp.op(text, text, jsonb) to authenticated, anon;

create temp table ids (name text primary key, value text);
grant all on ids to authenticated, anon;

-- ---------------------------------------------------------------------------------------
-- Laden anlegen
-- ---------------------------------------------------------------------------------------

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
insert into ids
select 'shop', (public.create_shop('Brudi Späti', 'Bilal', array['Metro', 'Selgros'])) ->> 'shopId';
select is(
  (select count(*)::int from public.suppliers),
  2,
  'Laden angelegt, Lieferanten-Startliste übernommen'
);
select is(
  (select trial_until from public.shops where name = 'Brudi Späti'),
  (now() at time zone 'Europe/Berlin')::date + 7,
  'Neuer Laden: Testversion bis heute + 7 Tage'
);
select is(
  (select premium_until from public.shops where name = 'Brudi Späti'),
  null,
  'Testversion setzt kein bezahltes Premium'
);

reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b', true);
select throws_ok(
  $$select public.create_shop('Fake', 'X')$$,
  'P0001', 'owner_account_required',
  'Anonyme Konten können keinen Laden anlegen'
);

-- ---------------------------------------------------------------------------------------
-- Einladung und Beitritt
-- ---------------------------------------------------------------------------------------

reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
insert into ids
select 'invite1', (public.create_invite((select value::uuid from ids where name = 'shop'))) ->> 'code';
select matches(
  (select value from ids where name = 'invite1'),
  '^[0-9A-HJKMNP-TV-Z]{8}$',
  'Einladungscode hat 8 Zeichen Crockford-Base32'
);

reset role;
set local role anon;
select is(
  (public.check_invite(lower((select value from ids where name = 'invite1')))) ->> 'shopName',
  'Brudi Späti',
  'check_invite geht ohne Anmeldung und ignoriert Kleinschreibung'
);
select throws_ok(
  $$select public.check_invite('ZZZZZZZZ')$$,
  'P0001', 'invite_invalid',
  'Falscher Code wird abgelehnt'
);
select throws_ok(
  $$select public.shop_snapshot((select value::uuid from ids where name = 'shop'))$$,
  '42501', null,
  'anon darf shop_snapshot nicht aufrufen'
);

reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b', true);
select lives_ok(
  format($$select public.accept_invite(%L, 'Ali')$$, (select value from ids where name = 'invite1')),
  'Testversion: Mitarbeiter tritt mit Code bei'
);
select is(
  (select slot::int from public.members where display_name = 'Ali'),
  1,
  'Erstes Subkonto bekommt Barcode-Slot 1'
);

reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c', true);
select throws_ok(
  format($$select public.accept_invite(%L, 'Can')$$, (select value from ids where name = 'invite1')),
  'P0001', 'invite_used',
  'Einladung gilt nur einmal'
);

-- Testversion vorbei: Free ist nur der Inhaber
reset role;
update public.shops set trial_until = current_date - 1 where name = 'Brudi Späti';
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select throws_ok(
  $$select public.create_invite((select value::uuid from ids where name = 'shop'))$$,
  'P0001', 'team_full',
  'Free: keine Einladung möglich'
);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b', true);
select throws_ok(
  $$select public.apply_ops((select value::uuid from ids where name = 'shop'),
    pg_temp.op('x0', 'shop.rename', '{"name":"egal"}'), now(), 'dev-b', 0)$$,
  'P0001', 'over_limit',
  'Free: Mitarbeiter aus der Testversion kann nur noch lesen'
);

-- Premium: drei Subkonten
reset role;
update public.shops set premium_until = current_date + 30 where name = 'Brudi Späti';
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
insert into ids
select 'invite2', (public.create_invite((select value::uuid from ids where name = 'shop'))) ->> 'code';
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c', true);
select lives_ok(
  format($$select public.accept_invite(%L, 'Can')$$, (select value from ids where name = 'invite2')),
  'Premium: zweites Subkonto darf beitreten'
);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
insert into ids
select 'invite3', (public.create_invite((select value::uuid from ids where name = 'shop'))) ->> 'code';
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e', true);
select lives_ok(
  format($$select public.accept_invite(%L, 'Emre')$$, (select value from ids where name = 'invite3')),
  'Premium: drittes Subkonto darf beitreten'
);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select throws_ok(
  $$select public.create_invite((select value::uuid from ids where name = 'shop'))$$,
  'P0001', 'team_full',
  'Premium: Inhaber + 3, kein vierter Platz'
);

-- ---------------------------------------------------------------------------------------
-- Mandantentrennung
-- ---------------------------------------------------------------------------------------

reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select lives_ok(
  $$select public.create_shop('Anderer Kiosk', 'Dora')$$,
  'Fremder Inhaber legt eigenen Laden an'
);
select is((select count(*)::int from public.shops), 1, 'Fremder sieht nur seinen eigenen Laden');
select is(
  (select count(*)::int from public.members where display_name in ('Bilal', 'Ali', 'Can')),
  0,
  'Fremder sieht keine fremden Mitglieder'
);
select throws_ok(
  $$select public.apply_ops((select value::uuid from ids where name = 'shop'),
    pg_temp.op('x1', 'shop.rename', '{"name":"gehackt"}'), now(), 'd', 0)$$,
  'P0001', 'not_member',
  'Fremder kann nicht in einen anderen Laden schreiben'
);

reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b', true);
select throws_ok(
  $$insert into public.products (shop_id, id, name, category, unit)
    values ((select value::uuid from ids where name = 'shop'), 'p_x', 'X', 'snacks', 'Stück')$$,
  '42501', null,
  'Direktes INSERT ist verboten'
);
select is(
  has_function_privilege('authenticated', 'private.writer(uuid)', 'execute'),
  false,
  'private.writer ist nicht über die API aufrufbar'
);
select is(
  has_function_privilege('anon', 'public.apply_ops(uuid, jsonb, timestamptz, text, bigint)', 'execute'),
  false,
  'anon darf apply_ops nicht aufrufen'
);

-- ---------------------------------------------------------------------------------------
-- Operationen und Bestand
-- ---------------------------------------------------------------------------------------

select is(
  public.apply_ops(
    (select value::uuid from ids where name = 'shop'),
    pg_temp.op('op1', 'product.create', jsonb_build_object(
      'product', jsonb_build_object(
        'id', 'p_cola', 'name', 'Cola 0,5', 'category', 'softdrinks', 'unit', 'Flasche',
        'stock', 10, 'minStock', 4, 'parLevel', 24, 'packSize', 24, 'purchasePrice', 0.89,
        'salesPrice', 1.8, 'deposit', 0.25, 'supplier', 'Getränke Hoffmann',
        'createdAt', now(), 'updatedAt', now()
      ),
      'movementId', 'm_anlage',
      -- vor einer Stunde angelegt, also vor der Zählung weiter unten
      'clientAt', now() - interval '1 hour'
    )),
    now(), 'dev-b', 0
  ) #>> '{results,0,status}',
  'ok',
  'Subkonto legt Produkt an'
);
select is(
  (select stock from public.products where id = 'p_cola'),
  10,
  'Anfangsbestand gesetzt'
);
select is(
  (select reason || ':' || actor_name from public.movements where id = 'm_anlage'),
  'anlage:Ali',
  'Anlage als Buchung mit Namen'
);
select is(
  (select count(*)::int from public.suppliers where name = 'Getränke Hoffmann'),
  1,
  'Neuer Lieferant gemerkt'
);

select is(
  public.apply_ops(
    (select value::uuid from ids where name = 'shop'),
    pg_temp.op('op2', 'stock.adjust',
      '{"productId":"p_cola","delta":-1,"reason":"verkauf","movementId":"m_v1"}'),
    now(), 'dev-b', 0
  ) #>> '{results,0,status}',
  'ok',
  'Verkauf −1'
);
select is(
  public.apply_ops(
    (select value::uuid from ids where name = 'shop'),
    pg_temp.op('op2', 'stock.adjust',
      '{"productId":"p_cola","delta":-1,"reason":"verkauf","movementId":"m_v1"}'),
    now(), 'dev-b', 0
  ) #>> '{results,0,status}',
  'duplicate',
  'Dieselbe Operation ein zweites Mal: nicht doppelt gebucht'
);

reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is(
  public.apply_ops(
    (select value::uuid from ids where name = 'shop'),
    pg_temp.op('op3', 'stock.adjust',
      '{"productId":"p_cola","delta":-2,"reason":"verkauf","movementId":"m_v2"}'),
    now(), 'dev-a', 0
  ) #>> '{results,0,status}',
  'ok',
  'Inhaber verkauft gleichzeitig −2'
);
select is((select stock from public.products where id = 'p_cola'), 7, 'Beide Verkäufe zählen: 10 − 1 − 2');
select is(
  (select sold from public.daily_stats where product_id = 'p_cola'),
  3,
  'Tagessumme Verkauf = 3'
);
select is(
  (select count(*)::int from public.activity
   where shop_id = (select value::uuid from ids where name = 'shop') and op_id in ('op1', 'op2', 'op3')),
  3,
  'Je Operation genau eine Protokollzeile'
);

-- Zählung vor einer Minute: 20 gezählt. Der Verkauf danach (−2, jetzt) kommt oben drauf.
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b', true);
select is(
  public.apply_ops(
    (select value::uuid from ids where name = 'shop'),
    pg_temp.op('op4', 'count.finish', jsonb_build_object('entries', jsonb_build_array(
      jsonb_build_object('productId', 'p_cola', 'counted', 20,
        'countedAt', now() - interval '1 minute', 'movementId', 'm_z1')
    ))),
    now(), 'dev-b', 0
  ) #>> '{results,0,status}',
  'ok',
  'Inventur abgeschlossen'
);
select is(
  (select stock from public.products where id = 'p_cola'),
  17,
  'Zählung 20, minus 3 Verkäufe nach dem Zählen = 17'
);

-- Wareneingang doppelt
select is(
  public.apply_ops(
    (select value::uuid from ids where name = 'shop'),
    pg_temp.op('op5', 'order.create', jsonb_build_object('order', jsonb_build_object(
      'id', 'o_1', 'supplier', 'Getränke Hoffmann', 'createdAt', now(), 'status', 'offen',
      'lines', jsonb_build_array(jsonb_build_object(
        'productId', 'p_cola', 'name', 'Cola 0,5', 'unit', 'Flasche', 'packSize', 24,
        'quantity', 24, 'purchasePrice', 0.89))
    ))),
    now(), 'dev-b', 0
  ) #>> '{results,0,status}',
  'ok',
  'Bestellung angelegt'
);
select is(
  public.apply_ops(
    (select value::uuid from ids where name = 'shop'),
    pg_temp.op('op6', 'order.receive', '{"orderId":"o_1","movementIds":{"p_cola":"m_l1"}}'),
    now(), 'dev-b', 0
  ) #>> '{results,0,status}',
  'ok',
  'Lieferung gebucht'
);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is(
  public.apply_ops(
    (select value::uuid from ids where name = 'shop'),
    pg_temp.op('op7', 'order.receive', '{"orderId":"o_1","movementIds":{"p_cola":"m_l2"}}'),
    now(), 'dev-a', 0
  ) #>> '{results,0,error}',
  'already_received',
  'Zweiter Wareneingang derselben Bestellung wird abgelehnt'
);
select is((select stock from public.products where id = 'p_cola'), 41, 'Lieferung nur einmal: 17 + 24');

-- ---------------------------------------------------------------------------------------
-- Premium läuft ab: Free, alle Subkonten nur noch lesend
-- ---------------------------------------------------------------------------------------

reset role;
update public.shops set premium_until = current_date - 1 where name = 'Brudi Späti';
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c', true);
select throws_ok(
  $$select public.apply_ops((select value::uuid from ids where name = 'shop'),
    pg_temp.op('op8', 'stock.adjust', '{"productId":"p_cola","delta":-1,"reason":"verkauf"}'),
    now(), 'dev-c', 0)$$,
  'P0001', 'over_limit',
  'Nach Ablauf von Premium: zweites Subkonto ist schreibgeschützt'
);
select is(
  (select count(*)::int from public.products),
  1,
  '… darf aber weiter lesen'
);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b', true);
select throws_ok(
  $$select public.apply_ops((select value::uuid from ids where name = 'shop'),
    pg_temp.op('op8b', 'stock.adjust', '{"productId":"p_cola","delta":-1,"reason":"verkauf"}'),
    now(), 'dev-b', 0)$$,
  'P0001', 'over_limit',
  'Free: auch das erste Subkonto ist schreibgeschützt'
);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is(
  public.apply_ops(
    (select value::uuid from ids where name = 'shop'),
    pg_temp.op('op9', 'stock.adjust', '{"productId":"p_cola","delta":-1,"reason":"verkauf"}'),
    now(), 'dev-a', 0
  ) #>> '{results,0,status}',
  'ok',
  'Free: der Inhaber schreibt weiter'
);

-- ---------------------------------------------------------------------------------------
-- Entfernen, Protokoll, Stand
-- ---------------------------------------------------------------------------------------

reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok(
  format(
    $$select public.remove_member(%L, %L)$$,
    (select value from ids where name = 'shop'),
    (select id from public.members where display_name = 'Can')
  ),
  'Inhaber entfernt ein Subkonto'
);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c', true);
select is((select count(*)::int from public.products), 0, 'Entferntes Subkonto sieht nichts mehr');

reset role;
select is(
  (select max(seq) = count(*) and min(seq) = 1 from public.activity
   where shop_id = (select value::uuid from ids where name = 'shop')),
  true,
  'Protokollnummern sind lückenlos'
);

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is(
  jsonb_array_length(
    public.shop_snapshot((select value::uuid from ids where name = 'shop'), array['op1', 'op999'])
      -> 'appliedOps'
  ),
  1,
  'Snapshot meldet, welche offenen Operationen schon angekommen sind'
);
select is(
  (public.shop_snapshot((select value::uuid from ids where name = 'shop')) #>> '{daily}')::jsonb
    -> to_char(now() at time zone 'Europe/Berlin', 'YYYY-MM-DD') -> 'p_cola' ->> 'sold',
  '4',
  'Snapshot liefert Tagessummen im Format der App'
);

-- Sicherung ersetzt die Daten
select is(
  (public.import_backup(
    (select value::uuid from ids where name = 'shop'),
    '{"format":"spaetistock-backup","settings":{"storeName":"Brudi Späti","ownerName":""},
      "products":[{"id":"p_a","name":"Wasser","category":"softdrinks","unit":"Flasche","stock":5,
        "minStock":2,"parLevel":10,"packSize":6,"purchasePrice":0.3,"salesPrice":1,"deposit":0.25,
        "supplier":"Metro","createdAt":"2026-09-01T10:00:00.000Z","updatedAt":"2026-09-01T10:00:00.000Z"}],
      "movements":[{"id":"m_a","productId":"p_a","productName":"Wasser","delta":-1,"before":6,"after":5,
        "reason":"verkauf","createdAt":"2026-09-02T10:00:00.000Z"}],
      "orders":[],"supplierPrices":[],"suppliers":[{"name":"Metro","lastUsedAt":"2026-09-01T10:00:00.000Z"}],
      "notes":[]}'::jsonb
  )) ->> 'products',
  '1',
  'Sicherung importiert'
);
select is(
  (select string_agg(id, ',') from public.products where shop_id = (select value::uuid from ids where name = 'shop')),
  'p_a',
  'Import ersetzt den alten Bestand'
);
select is(
  (select sold from public.daily_stats where product_id = 'p_a' and day = '2026-09-02'),
  1,
  'Ohne Tagessummen in der Sicherung werden sie aus den Buchungen gebildet'
);

reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b', true);
select throws_ok(
  $$select public.import_backup((select value::uuid from ids where name = 'shop'), '{}'::jsonb)$$,
  'P0001', 'owner_only',
  'Nur der Inhaber darf eine Sicherung einspielen'
);

select * from finish();
rollback;
