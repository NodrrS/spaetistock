-- Bausteine für alle Schreibfunktionen: JSON im Format der App, Schreibrecht, Protokoll,
-- Bestand und Tagessummen. Alles in private (nicht über die API erreichbar); aufgerufen wird
-- es nur aus SECURITY-DEFINER-Funktionen in public.

-- ISO-Zeit wie JavaScripts toISOString(): immer UTC mit Millisekunden und „Z“. Die App
-- vergleicht Zeitstempel teils als Text (sortedSuppliers) – das Postgres-Format „+00:00“
-- würde dabei falsch sortieren.
create function private.iso(p_at timestamptz)
returns text
language sql
stable
set search_path = ''
as $$
  select to_char(p_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;

create function private.shop_json(s public.shops)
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
    'complimentary', s.complimentary,
    'memberLimitOverride', s.member_limit_override,
    'createdAt', private.iso(s.created_at)
  ))
$$;

create function private.member_json(m public.members)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', m.id,
    'role', m.role,
    'displayName', m.display_name,
    'slot', m.slot,
    'joinedAt', private.iso(m.joined_at),
    'removedAt', private.iso(m.removed_at)
  ))
$$;

create function private.product_json(p public.products)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'category', p.category,
    'unit', p.unit,
    'barcode', p.barcode,
    'stock', p.stock,
    'minStock', p.min_stock,
    'parLevel', p.par_level,
    'packSize', p.pack_size,
    'purchasePrice', p.purchase_price,
    'salesPrice', p.sales_price,
    'deposit', p.deposit,
    'supplier', p.supplier,
    'createdAt', private.iso(p.created_at),
    'updatedAt', private.iso(p.updated_at),
    'updatedByName', p.updated_by_name
  ))
$$;

create function private.movement_json(m public.movements)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', m.id,
    'productId', m.product_id,
    'productName', m.product_name,
    'delta', m.delta,
    'before', m.before,
    'after', m.after,
    'reason', m.reason,
    'note', m.note,
    'createdAt', private.iso(m.occurred_at),
    'memberId', m.member_id,
    'actorName', m.actor_name
  ))
$$;

create function private.order_json(o public.orders)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', o.id,
    'supplier', o.supplier,
    'status', o.status,
    'lines', o.lines,
    'createdAt', private.iso(o.created_at),
    'receivedAt', private.iso(o.received_at),
    'createdByName', o.created_by_name,
    'receivedByName', o.received_by_name
  ))
$$;

create function private.price_json(p public.supplier_prices)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', p.id,
    'productId', p.product_id,
    'supplier', p.supplier,
    'packPrice', p.pack_price,
    'packSize', p.pack_size,
    'note', p.note,
    'updatedAt', private.iso(p.updated_at)
  ))
$$;

create function private.supplier_json(s public.suppliers)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('name', s.name, 'lastUsedAt', private.iso(s.last_used_at))
$$;

create function private.note_json(n public.notes)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', n.id,
    'title', n.title,
    'body', n.body,
    'createdAt', private.iso(n.created_at),
    'updatedAt', private.iso(n.updated_at),
    'updatedByName', n.updated_by_name
  ))
$$;

create function private.activity_json(a public.activity)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'seq', a.seq,
    'opId', a.op_id,
    'deviceId', a.device_id,
    'memberId', a.member_id,
    'actorName', a.actor_name,
    'kind', a.kind,
    'entity', a.entity,
    'entityId', a.entity_id,
    'summary', a.summary,
    'data', a.data,
    'resync', a.resync,
    'feed', a.feed,
    'createdAt', private.iso(a.created_at)
  ))
$$;

-- ---------------------------------------------------------------------------------------
-- Pakete und Schreibrecht
-- ---------------------------------------------------------------------------------------

create function private.premium_active(s public.shops)
returns boolean
language sql
stable
set search_path = ''
as $$
  select s.premium_until is not null
    and s.premium_until >= (now() at time zone s.timezone)::date
$$;

-- Subkonten (ohne Inhaber), die schreiben dürfen: Free 1, Premium 3, sonst die Ausnahme.
create function private.member_limit(s public.shops)
returns int
language sql
stable
set search_path = ''
as $$
  select coalesce(
    s.member_limit_override,
    case when private.premium_active(s) then 3 else 1 end
  )
$$;

create function private.active_member_count(p_shop uuid)
returns int
language sql
stable
set search_path = ''
as $$
  select count(*)::int from public.members
  where shop_id = p_shop and role = 'member' and removed_at is null
$$;

-- Das Mitglied des angemeldeten Kontos, wenn es schreiben darf. Der Inhaber darf immer;
-- Subkonten nur, solange sie zu den frühesten N gehören (N = member_limit). Läuft Premium
-- aus, werden die zuletzt Beigetretenen schreibgeschützt – ihre Daten bleiben.
create function private.writer(p_shop uuid)
returns public.members
language plpgsql
stable
set search_path = ''
as $$
declare
  v_member public.members;
  v_shop public.shops;
  v_rank int;
begin
  select * into v_member from public.members
  where shop_id = p_shop and user_id = auth.uid() and removed_at is null;
  if not found then
    raise exception 'not_member';
  end if;
  if v_member.role = 'owner' then
    return v_member;
  end if;

  select * into v_shop from public.shops where id = p_shop;
  -- Rangfolge nach Beitritt; der Slot (wird nie neu vergeben, wächst also mit jedem
  -- Beitritt) entscheidet eindeutig, wenn zwei in derselben Sekunde beitreten.
  select count(*) into v_rank from public.members o
  where o.shop_id = p_shop and o.role = 'member' and o.removed_at is null
    and (o.joined_at, o.slot) <= (v_member.joined_at, v_member.slot);
  if v_rank > private.member_limit(v_shop) then
    raise exception 'over_limit';
  end if;
  return v_member;
end
$$;

-- Zeitpunkt einer Operation: Uhrzeit des Handys, um dessen Abweichung korrigiert, nie in
-- der Zukunft.
create function private.op_time(p_client_at text, p_skew interval)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select least(coalesce(p_client_at::timestamptz + p_skew, now()), now())
$$;

-- ---------------------------------------------------------------------------------------
-- Änderungsprotokoll
-- ---------------------------------------------------------------------------------------

-- Schreibt eine activity-Zeile mit der nächsten lückenlosen Nummer des Ladens. Das Update
-- auf shops sperrt die Zeile bis zum Ende der Transaktion – Schreibvorgänge eines Ladens
-- laufen dadurch nacheinander, und die Nummern kommen in Commit-Reihenfolge an.
create function private.emit(
  p_shop uuid,
  p_member public.members,
  p_op_id text,
  p_device text,
  p_kind text,
  p_entity text,
  p_entity_id text,
  p_summary jsonb,
  p_data jsonb,
  p_feed boolean default true,
  p_resync boolean default false
)
returns bigint
language plpgsql
set search_path = ''
as $$
declare
  v_seq bigint;
begin
  update public.shops set activity_seq = activity_seq + 1
  where id = p_shop
  returning activity_seq into v_seq;

  insert into public.activity (
    shop_id, seq, op_id, device_id, member_id, actor_name, kind, entity, entity_id,
    summary, data, resync, feed
  ) values (
    p_shop, v_seq, p_op_id, p_device, p_member.id, coalesce(p_member.display_name, 'System'),
    p_kind, p_entity, p_entity_id, coalesce(p_summary, '{}'::jsonb), p_data, p_resync, p_feed
  );
  return v_seq;
end
$$;

-- ---------------------------------------------------------------------------------------
-- Bestand und Tagessummen
-- ---------------------------------------------------------------------------------------

-- Feld der Tagessumme wie fieldOf() in lib/daily.ts; null = zählt nicht.
create function private.daily_field(p_reason text, p_delta int)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_delta = 0 or p_reason in ('anlage', 'import') then null
    when p_delta < 0 then case p_reason
      when 'verkauf' then 'sold'
      when 'schwund' then 'shrink'
      when 'zaehlung' then 'count_loss'
      else 'minus'
    end
    else case p_reason
      when 'lieferung' then 'delivered'
      when 'zaehlung' then 'count_gain'
      else 'plus'
    end
  end
$$;

create function private.bump_daily(
  p_shop uuid,
  p_product text,
  p_reason text,
  p_delta int,
  p_at timestamptz
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_field text := private.daily_field(p_reason, p_delta);
  v_day date;
begin
  if v_field is null then
    return;
  end if;
  select (p_at at time zone s.timezone)::date into v_day from public.shops s where s.id = p_shop;
  insert into public.daily_stats (shop_id, day, product_id)
  values (p_shop, v_day, p_product)
  on conflict do nothing;
  execute format(
    'update public.daily_stats set %I = %I + $1 where shop_id = $2 and day = $3 and product_id = $4',
    v_field, v_field
  ) using abs(p_delta), p_shop, v_day, p_product;
end
$$;

-- Der einzige Weg, Bestand zu ändern: Delta (Verkauf, Lieferung, Korrektur) oder fester
-- Wert (getippter Bestand, Zählung, Import). Begrenzt auf ≥ 0 wie in der App, schreibt
-- Buchung und Tagessumme mit. Liefert {product, movement} oder null, wenn sich nichts ändert.
create function private.apply_stock(
  p_shop uuid,
  p_member public.members,
  p_product text,
  p_mode text,
  p_value int,
  p_reason text,
  p_note text,
  p_movement text,
  p_at timestamptz
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_product public.products;
  v_before int;
  v_after int;
  v_movement public.movements;
begin
  select * into v_product from public.products
  where shop_id = p_shop and id = p_product and deleted_at is null
  for update;
  if not found then
    raise exception 'product_gone';
  end if;

  v_before := v_product.stock;
  v_after := greatest(case when p_mode = 'delta' then v_before + p_value else p_value end, 0);
  if v_after = v_before then
    return null;
  end if;

  update public.products
  set stock = v_after, updated_at = p_at, updated_by = p_member.id,
      updated_by_name = p_member.display_name
  where shop_id = p_shop and id = p_product
  returning * into v_product;

  insert into public.movements (
    shop_id, id, product_id, product_name, delta, before, after, reason, note, occurred_at,
    member_id, actor_name
  ) values (
    p_shop,
    coalesce(nullif(p_movement, ''), 'm_' || substr(md5(random()::text), 1, 14)),
    p_product, v_product.name, v_after - v_before, v_before, v_after, p_reason,
    nullif(p_note, ''), p_at, p_member.id, p_member.display_name
  )
  returning * into v_movement;

  perform private.bump_daily(p_shop, p_product, p_reason, v_after - v_before, p_at);

  return jsonb_build_object(
    'product', private.product_json(v_product),
    'movement', private.movement_json(v_movement)
  );
end
$$;

-- Lieferantenliste wie withSuppliers() in lib/store.ts: neue Namen kommen dazu, bekannte
-- bekommen ein frisches Datum und behalten ihre Schreibweise. Liefert die Zeilen als JSON.
create function private.touch_suppliers(p_shop uuid, p_names text[], p_at timestamptz)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_name text;
  v_row public.suppliers;
  v_out jsonb := '[]'::jsonb;
begin
  foreach v_name in array coalesce(p_names, '{}') loop
    v_name := btrim(coalesce(v_name, ''));
    continue when v_name = '';
    insert into public.suppliers (shop_id, name, last_used_at)
    values (p_shop, v_name, p_at)
    on conflict (shop_id, key) do update set last_used_at = excluded.last_used_at
    returning * into v_row;
    v_out := v_out || jsonb_build_array(private.supplier_json(v_row));
  end loop;
  return v_out;
end
$$;

-- Tagessummen eines Ladens im Format von DailyStats (Tag → Produkt → DayStat ohne Nullen).
create function private.daily_json(p_shop uuid, p_since date default null)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(day_key, products), '{}'::jsonb)
  from (
    select to_char(d.day, 'YYYY-MM-DD') as day_key,
      jsonb_object_agg(d.product_id, jsonb_strip_nulls(jsonb_build_object(
        'sold', nullif(d.sold, 0),
        'minus', nullif(d.minus, 0),
        'shrink', nullif(d.shrink, 0),
        'countLoss', nullif(d.count_loss, 0),
        'delivered', nullif(d.delivered, 0),
        'plus', nullif(d.plus, 0),
        'countGain', nullif(d.count_gain, 0)
      ))) as products
    from public.daily_stats d
    join public.products p
      on p.shop_id = d.shop_id and p.id = d.product_id and p.deleted_at is null
    where d.shop_id = p_shop and (p_since is null or d.day >= p_since)
    group by d.day
  ) days
$$;

-- Ersetzt die Tagessummen eines Ladens aus DailyStats-JSON (Sicherung, Demo-Verlauf).
create function private.load_daily(p_shop uuid, p_daily jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_day record;
  v_stat record;
begin
  for v_day in select key, value from jsonb_each(coalesce(p_daily, '{}'::jsonb)) loop
    for v_stat in select key, value from jsonb_each(v_day.value) loop
      insert into public.daily_stats (
        shop_id, day, product_id, sold, minus, shrink, count_loss, delivered, plus, count_gain
      ) values (
        p_shop, v_day.key::date, v_stat.key,
        coalesce((v_stat.value ->> 'sold')::int, 0),
        coalesce((v_stat.value ->> 'minus')::int, 0),
        coalesce((v_stat.value ->> 'shrink')::int, 0),
        coalesce((v_stat.value ->> 'countLoss')::int, 0),
        coalesce((v_stat.value ->> 'delivered')::int, 0),
        coalesce((v_stat.value ->> 'plus')::int, 0),
        coalesce((v_stat.value ->> 'countGain')::int, 0)
      )
      on conflict (shop_id, day, product_id) do update set
        sold = excluded.sold, minus = excluded.minus, shrink = excluded.shrink,
        count_loss = excluded.count_loss, delivered = excluded.delivered,
        plus = excluded.plus, count_gain = excluded.count_gain;
    end loop;
  end loop;
end
$$;
