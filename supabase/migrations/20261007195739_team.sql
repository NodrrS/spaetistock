-- Laden anlegen, Team (Einladung, Beitritt, Entfernen) und der komplette Stand eines Ladens.

create function private.require_user()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in';
  end if;
  return auth.uid();
end
$$;

create function private.require_owner(p_shop uuid)
returns public.members
language plpgsql
stable
set search_path = ''
as $$
declare
  v_member public.members;
begin
  select * into v_member from public.members
  where shop_id = p_shop and user_id = auth.uid() and removed_at is null and role = 'owner';
  if not found then
    raise exception 'owner_only';
  end if;
  return v_member;
end
$$;

-- Laden + Inhaber. Nur mit E-Mail-Konto (nicht anonym) und nur, wenn das Konto noch zu
-- keinem Laden gehört. p_suppliers: die Startliste der App (lib/catalog.ts, SUPPLIERS).
create function public.create_shop(p_name text, p_display_name text, p_suppliers text[] default '{}')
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

-- Zeichen für Einladungscodes: Crockford-Base32 ohne I, L, O, U (32 Zeichen, 256 % 32 = 0).
create function private.new_invite_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  v_bytes bytea := extensions.gen_random_bytes(8);
  v_code text := '';
begin
  for i in 0..7 loop
    v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1);
  end loop;
  return v_code;
end
$$;

-- Neue Einladung (ersetzt eine noch offene). Nur wenn noch ein Platz frei ist.
create function public.create_invite(p_shop uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner public.members := private.require_owner(p_shop);
  v_shop public.shops;
  v_invite public.invites;
begin
  select * into v_shop from public.shops where id = p_shop for update;
  if private.active_member_count(p_shop) >= private.member_limit(v_shop) then
    raise exception 'team_full';
  end if;

  update public.invites set revoked_at = now()
  where shop_id = p_shop and revoked_at is null and uses < max_uses and expires_at > now();

  loop
    begin
      insert into public.invites (code, shop_id, created_by)
      values (private.new_invite_code(), p_shop, v_owner.id)
      returning * into v_invite;
      exit;
    exception when unique_violation then
      -- extrem selten: noch einmal würfeln
    end;
  end loop;

  return jsonb_build_object('code', v_invite.code, 'expiresAt', private.iso(v_invite.expires_at));
end
$$;

create function public.revoke_invite(p_shop uuid, p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_owner(p_shop);
  update public.invites set revoked_at = now()
  where shop_id = p_shop and code = upper(p_code) and revoked_at is null;
end
$$;

-- Die offene Einladung des Ladens (für den Team-Bildschirm des Inhabers), sonst null.
create function public.open_invite(p_shop uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invite public.invites;
begin
  perform private.require_owner(p_shop);
  select * into v_invite from public.invites
  where shop_id = p_shop and revoked_at is null and uses < max_uses and expires_at > now()
  order by created_at desc
  limit 1;
  if not found then
    return null;
  end if;
  return jsonb_build_object('code', v_invite.code, 'expiresAt', private.iso(v_invite.expires_at));
end
$$;

-- Prüft einen Code VOR der anonymen Anmeldung – ein Tippfehler erzeugt so kein Konto.
create function private.valid_invite(p_code text, p_lock boolean)
returns public.invites
language plpgsql
set search_path = ''
as $$
declare
  v_invite public.invites;
begin
  if p_lock then
    select * into v_invite from public.invites where code = upper(btrim(p_code)) for update;
  else
    select * into v_invite from public.invites where code = upper(btrim(p_code));
  end if;
  if not found or v_invite.revoked_at is not null then
    raise exception 'invite_invalid';
  end if;
  if v_invite.expires_at <= now() then
    raise exception 'invite_expired';
  end if;
  if v_invite.uses >= v_invite.max_uses then
    raise exception 'invite_used';
  end if;
  return v_invite;
end
$$;

create function public.check_invite(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invite public.invites := private.valid_invite(p_code, false);
begin
  return (
    select jsonb_build_object(
      'shopName', s.name,
      'invitedBy', m.display_name,
      'expiresAt', private.iso(v_invite.expires_at)
    )
    from public.shops s
    join public.members m on m.id = v_invite.created_by
    where s.id = v_invite.shop_id
  );
end
$$;

-- Beitritt mit Code und Namen. Das Konto ist meist anonym (Mitarbeiter-Handy).
create function public.accept_invite(p_code text, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_invite public.invites := private.valid_invite(p_code, true);
  v_shop public.shops;
  v_member public.members;
  v_slot int;
begin
  if exists (select 1 from public.members where user_id = v_user and removed_at is null) then
    raise exception 'already_member';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) = 0 then
    raise exception 'name_required';
  end if;

  select * into v_shop from public.shops where id = v_invite.shop_id for update;
  if private.active_member_count(v_shop.id) >= private.member_limit(v_shop) then
    raise exception 'team_full';
  end if;

  -- Kleinster freie Barcode-Slot; auch entfernte Mitglieder behalten ihren.
  select min(g.n) into v_slot
  from generate_series(1, 99) as g(n)
  where not exists (
    select 1 from public.members m where m.shop_id = v_shop.id and m.slot = g.n
  );
  if v_slot is null then
    raise exception 'team_full';
  end if;

  insert into public.members (shop_id, user_id, role, display_name, slot)
  values (v_shop.id, v_user, 'member', btrim(p_name), v_slot)
  returning * into v_member;
  update public.invites set uses = uses + 1 where code = v_invite.code;

  perform private.emit(
    v_shop.id, v_member, null, null, 'member.joined', 'member', v_member.id::text,
    jsonb_build_object('name', v_member.display_name),
    jsonb_build_object('members', jsonb_build_array(private.member_json(v_member)))
  );
  return jsonb_build_object('shopId', v_shop.id, 'memberId', v_member.id);
end
$$;

create function public.remove_member(p_shop uuid, p_member uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner public.members := private.require_owner(p_shop);
  v_member public.members;
begin
  perform 1 from public.shops where id = p_shop for update;
  update public.members set removed_at = now()
  where shop_id = p_shop and id = p_member and role = 'member' and removed_at is null
  returning * into v_member;
  if not found then
    raise exception 'member_gone';
  end if;
  perform private.emit(
    p_shop, v_owner, null, null, 'member.removed', 'member', v_member.id::text,
    jsonb_build_object('name', v_member.display_name),
    jsonb_build_object('members', jsonb_build_array(private.member_json(v_member)))
  );
end
$$;

create function public.leave_shop(p_shop uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member public.members;
begin
  perform 1 from public.shops where id = p_shop for update;
  update public.members set removed_at = now()
  where shop_id = p_shop and user_id = auth.uid() and role = 'member' and removed_at is null
  returning * into v_member;
  if not found then
    raise exception 'member_gone';
  end if;
  perform private.emit(
    p_shop, v_member, null, null, 'member.left', 'member', v_member.id::text,
    jsonb_build_object('name', v_member.display_name),
    jsonb_build_object('members', jsonb_build_array(private.member_json(v_member)))
  );
end
$$;

create function public.rename_me(p_shop uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old text;
  v_member public.members;
begin
  perform 1 from public.shops where id = p_shop for update;
  select display_name into v_old from public.members
  where shop_id = p_shop and user_id = auth.uid() and removed_at is null;
  update public.members set display_name = btrim(p_name)
  where shop_id = p_shop and user_id = auth.uid() and removed_at is null
  returning * into v_member;
  if not found then
    raise exception 'not_member';
  end if;
  perform private.emit(
    p_shop, v_member, null, null, 'member.renamed', 'member', v_member.id::text,
    jsonb_build_object('name', v_member.display_name, 'from', v_old),
    jsonb_build_object('members', jsonb_build_array(private.member_json(v_member)))
  );
end
$$;

create function public.mark_seen(p_shop uuid, p_seq bigint)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.members set last_seen_seq = greatest(last_seen_seq, p_seq)
  where shop_id = p_shop and user_id = auth.uid() and removed_at is null
$$;

-- Der komplette Stand eines Ladens für ein Handy: nach dem Login, nach einer Lücke im
-- Protokoll oder nach einem großen Import. FOR SHARE wartet auf laufende apply_ops, damit
-- seq und Daten zusammenpassen. p_pending: opIds aus der Outbox des Handys – die schon
-- angekommenen kommen in appliedOps zurück.
create function public.shop_snapshot(p_shop uuid, p_pending text[] default '{}')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shop public.shops;
  v_me public.members;
begin
  select * into v_me from public.members
  where shop_id = p_shop and user_id = auth.uid() and removed_at is null;
  if not found then
    raise exception 'not_member';
  end if;
  select * into v_shop from public.shops where id = p_shop for share;

  return jsonb_build_object(
    'seq', v_shop.activity_seq,
    'shop', private.shop_json(v_shop),
    'me', private.member_json(v_me) || jsonb_build_object('lastSeenSeq', v_me.last_seen_seq),
    'members', (
      select coalesce(jsonb_agg(private.member_json(m) order by m.joined_at), '[]'::jsonb)
      from public.members m where m.shop_id = p_shop and m.removed_at is null
    ),
    'products', (
      select coalesce(jsonb_agg(private.product_json(p) order by p.created_at, p.id), '[]'::jsonb)
      from public.products p where p.shop_id = p_shop and p.deleted_at is null
    ),
    'movements', (
      select coalesce(jsonb_agg(private.movement_json(m) order by m.occurred_at desc, m.id desc), '[]'::jsonb)
      from (
        select mv.* from public.movements mv
        join public.products p
          on p.shop_id = mv.shop_id and p.id = mv.product_id and p.deleted_at is null
        where mv.shop_id = p_shop
        order by mv.occurred_at desc, mv.id desc
        limit 400
      ) m
    ),
    'orders', (
      select coalesce(jsonb_agg(private.order_json(o) order by o.created_at desc), '[]'::jsonb)
      from public.orders o
      where o.shop_id = p_shop
        and (o.status = 'offen' or o.created_at > now() - interval '180 days')
    ),
    'supplierPrices', (
      select coalesce(jsonb_agg(private.price_json(sp) order by sp.updated_at, sp.id), '[]'::jsonb)
      from public.supplier_prices sp where sp.shop_id = p_shop
    ),
    'suppliers', (
      select coalesce(jsonb_agg(private.supplier_json(s) order by s.name), '[]'::jsonb)
      from public.suppliers s where s.shop_id = p_shop
    ),
    'notes', (
      select coalesce(jsonb_agg(private.note_json(n) order by n.created_at desc), '[]'::jsonb)
      from public.notes n where n.shop_id = p_shop
    ),
    'daily', private.daily_json(p_shop),
    'feed', (
      select coalesce(jsonb_agg(private.activity_json(a) - 'data' order by a.seq), '[]'::jsonb)
      from (
        select * from public.activity
        where shop_id = p_shop and feed
        order by seq desc
        limit 100
      ) a
    ),
    'appliedOps', (
      select coalesce(jsonb_agg(op_id), '[]'::jsonb)
      from public.activity
      where shop_id = p_shop and op_id = any(coalesce(p_pending, '{}'))
    )
  );
end
$$;

-- Löscht alle Daten eines Ladens (nicht den Laden und nicht das Team).
create function private.wipe_shop_data(p_shop uuid)
returns void
language sql
set search_path = ''
as $$
  delete from public.daily_stats where shop_id = p_shop;
  delete from public.movements where shop_id = p_shop;
  delete from public.orders where shop_id = p_shop;
  delete from public.supplier_prices where shop_id = p_shop;
  delete from public.suppliers where shop_id = p_shop;
  delete from public.notes where shop_id = p_shop;
  delete from public.products where shop_id = p_shop;
$$;

-- Übernimmt eine Sicherung (ParsedBackup aus lib/dataExchange.ts) und ERSETZT dabei die
-- Daten des Ladens – so wie „Sicherung wiederherstellen“ in der App. Auch die Migration der
-- lokalen Daten beim ersten Login läuft hierüber. Wiederholbar.
create function public.import_backup(p_shop uuid, p_backup jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner public.members := private.require_owner(p_shop);
  v_item jsonb;
  v_products int;
  v_movements int;
begin
  perform 1 from public.shops where id = p_shop for update;
  perform private.wipe_shop_data(p_shop);

  if btrim(coalesce(p_backup #>> '{settings,storeName}', '')) <> '' then
    update public.shops set name = left(btrim(p_backup #>> '{settings,storeName}'), 80)
    where id = p_shop;
  end if;

  insert into public.products (
    shop_id, id, name, category, unit, barcode, stock, min_stock, par_level, pack_size,
    purchase_price, sales_price, deposit, supplier, created_at, updated_at
  )
  select p_shop, p ->> 'id', p ->> 'name', p ->> 'category', p ->> 'unit',
    nullif(p ->> 'barcode', ''), greatest(coalesce((p ->> 'stock')::int, 0), 0),
    coalesce((p ->> 'minStock')::int, 0), coalesce((p ->> 'parLevel')::int, 0),
    coalesce((p ->> 'packSize')::int, 1), coalesce((p ->> 'purchasePrice')::numeric, 0),
    coalesce((p ->> 'salesPrice')::numeric, 0), coalesce((p ->> 'deposit')::numeric, 0),
    coalesce(p ->> 'supplier', ''),
    coalesce((p ->> 'createdAt')::timestamptz, now()),
    coalesce((p ->> 'updatedAt')::timestamptz, now())
  from jsonb_array_elements(coalesce(p_backup -> 'products', '[]'::jsonb)) p
  on conflict do nothing;
  get diagnostics v_products = row_count;

  insert into public.movements (
    shop_id, id, product_id, product_name, delta, before, after, reason, note, occurred_at
  )
  select p_shop, m ->> 'id', m ->> 'productId', m ->> 'productName', (m ->> 'delta')::int,
    (m ->> 'before')::int, (m ->> 'after')::int, m ->> 'reason', nullif(m ->> 'note', ''),
    coalesce((m ->> 'createdAt')::timestamptz, now())
  from jsonb_array_elements(coalesce(p_backup -> 'movements', '[]'::jsonb)) m
  on conflict do nothing;
  get diagnostics v_movements = row_count;

  insert into public.orders (shop_id, id, supplier, status, lines, created_at, received_at)
  select p_shop, o ->> 'id', o ->> 'supplier', o ->> 'status', coalesce(o -> 'lines', '[]'::jsonb),
    coalesce((o ->> 'createdAt')::timestamptz, now()), (o ->> 'receivedAt')::timestamptz
  from jsonb_array_elements(coalesce(p_backup -> 'orders', '[]'::jsonb)) o
  on conflict do nothing;

  insert into public.supplier_prices (
    shop_id, id, product_id, supplier, pack_price, pack_size, note, updated_at
  )
  select p_shop, sp ->> 'id', sp ->> 'productId', sp ->> 'supplier',
    coalesce((sp ->> 'packPrice')::numeric, 0), coalesce((sp ->> 'packSize')::int, 1),
    nullif(sp ->> 'note', ''), coalesce((sp ->> 'updatedAt')::timestamptz, now())
  from jsonb_array_elements(coalesce(p_backup -> 'supplierPrices', '[]'::jsonb)) sp
  on conflict do nothing;

  insert into public.suppliers (shop_id, name, last_used_at)
  select p_shop, btrim(s ->> 'name'), coalesce((s ->> 'lastUsedAt')::timestamptz, now())
  from jsonb_array_elements(coalesce(p_backup -> 'suppliers', '[]'::jsonb)) s
  where btrim(coalesce(s ->> 'name', '')) <> ''
  on conflict do nothing;

  insert into public.notes (shop_id, id, title, body, created_at, updated_at)
  select p_shop, n ->> 'id', coalesce(n ->> 'title', ''), coalesce(n ->> 'body', ''),
    coalesce((n ->> 'createdAt')::timestamptz, now()), coalesce((n ->> 'updatedAt')::timestamptz, now())
  from jsonb_array_elements(coalesce(p_backup -> 'notes', '[]'::jsonb)) n
  on conflict do nothing;

  if jsonb_typeof(p_backup -> 'daily') = 'object' then
    perform private.load_daily(p_shop, p_backup -> 'daily');
  else
    -- Ältere Sicherungen ohne Tagessummen: aus ihren Buchungen nachbilden (wie die App).
    for v_item in select value from jsonb_array_elements(coalesce(p_backup -> 'movements', '[]'::jsonb)) loop
      perform private.bump_daily(
        p_shop, v_item ->> 'productId', v_item ->> 'reason', (v_item ->> 'delta')::int,
        coalesce((v_item ->> 'createdAt')::timestamptz, now())
      );
    end loop;
  end if;

  perform private.emit(
    p_shop, v_owner, null, null, 'backup.restored', 'shop', p_shop::text,
    jsonb_build_object('products', v_products, 'movements', v_movements),
    null, true, true
  );
  return jsonb_build_object('products', v_products, 'movements', v_movements);
end
$$;

-- „Alle Daten löschen“: Ladendaten weg, Lieferanten-Startliste neu, Team bleibt.
create function public.reset_shop(p_shop uuid, p_suppliers text[] default '{}')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner public.members := private.require_owner(p_shop);
begin
  perform 1 from public.shops where id = p_shop for update;
  perform private.wipe_shop_data(p_shop);
  perform private.touch_suppliers(p_shop, p_suppliers, now());
  perform private.emit(
    p_shop, v_owner, null, null, 'shop.reset', 'shop', p_shop::text, '{}'::jsonb, null, true, true
  );
end
$$;

-- DSGVO: Laden mit allen Daten endgültig löschen. Zur Sicherheit muss der Name stimmen.
create function public.delete_shop(p_shop uuid, p_confirm_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_owner(p_shop);
  if not exists (
    select 1 from public.shops where id = p_shop and lower(btrim(name)) = lower(btrim(p_confirm_name))
  ) then
    raise exception 'confirm_name_mismatch';
  end if;
  delete from public.shops where id = p_shop;
end
$$;

-- Für den täglichen Keep-alive (gegen das Pausieren im Free-Plan) und Erreichbarkeitstests.
create function public.ping()
returns text
language sql
stable
set search_path = ''
as $$
  select 'ok'
$$;
