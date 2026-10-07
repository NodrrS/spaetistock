-- Operationen der App und apply_ops, der einzige Schreibweg für Ladendaten.
--
-- Eine Operation ist ein JSON-Objekt {opId, kind, v, clientAt, …}. Die App löst Werte selbst
-- auf (normalisierte Preise, Import-Abgleich) und schickt fertige Zeilen; der Server rechnet
-- nur dort selbst, wo zwei Handys gleichzeitig wirken können: beim Bestand (Deltas, Zählung,
-- Wareneingang).
--
-- Jede angenommene Operation erzeugt genau eine activity-Zeile mit ihrer opId. Daran erkennt
-- die App, dass die Operation angekommen ist, und eine doppelt gesendete Operation wird kein
-- zweites Mal gebucht.

create type private.op_result as (
  entity text,
  entity_id text,
  summary jsonb,
  data jsonb,
  feed boolean,
  resync boolean
);

-- Produktzeile aus dem JSON der App (Product), Bestand zunächst 0.
create function private.insert_product(
  p_shop uuid,
  p_member public.members,
  p_product jsonb,
  p_stock int,
  p_at timestamptz
)
returns public.products
language plpgsql
set search_path = ''
as $$
declare
  v_row public.products;
begin
  insert into public.products (
    shop_id, id, name, category, unit, barcode, stock, min_stock, par_level, pack_size,
    purchase_price, sales_price, deposit, supplier, created_at, updated_at, updated_by,
    updated_by_name
  ) values (
    p_shop,
    p_product ->> 'id',
    btrim(p_product ->> 'name'),
    p_product ->> 'category',
    p_product ->> 'unit',
    nullif(p_product ->> 'barcode', ''),
    greatest(p_stock, 0),
    coalesce((p_product ->> 'minStock')::int, 0),
    coalesce((p_product ->> 'parLevel')::int, 0),
    coalesce((p_product ->> 'packSize')::int, 1),
    coalesce((p_product ->> 'purchasePrice')::numeric, 0),
    coalesce((p_product ->> 'salesPrice')::numeric, 0),
    coalesce((p_product ->> 'deposit')::numeric, 0),
    coalesce(p_product ->> 'supplier', ''),
    p_at,
    p_at,
    p_member.id,
    p_member.display_name
  )
  on conflict (shop_id, id) do nothing
  returning * into v_row;
  if not found then
    raise exception 'duplicate_product';
  end if;
  return v_row;
end
$$;

-- Felder aus einem Partial<ProductDraft>; Bestand wird hier nie gesetzt.
create function private.patch_product(
  p_shop uuid,
  p_member public.members,
  p_id text,
  p_patch jsonb,
  p_at timestamptz
)
returns public.products
language plpgsql
set search_path = ''
as $$
declare
  v_row public.products;
begin
  update public.products set
    name = coalesce(btrim(p_patch ->> 'name'), name),
    category = coalesce(p_patch ->> 'category', category),
    unit = coalesce(p_patch ->> 'unit', unit),
    barcode = case when p_patch ? 'barcode' then nullif(p_patch ->> 'barcode', '') else barcode end,
    min_stock = coalesce((p_patch ->> 'minStock')::int, min_stock),
    par_level = coalesce((p_patch ->> 'parLevel')::int, par_level),
    pack_size = coalesce((p_patch ->> 'packSize')::int, pack_size),
    purchase_price = coalesce((p_patch ->> 'purchasePrice')::numeric, purchase_price),
    sales_price = coalesce((p_patch ->> 'salesPrice')::numeric, sales_price),
    deposit = coalesce((p_patch ->> 'deposit')::numeric, deposit),
    supplier = coalesce(p_patch ->> 'supplier', supplier),
    updated_at = p_at,
    updated_by = p_member.id,
    updated_by_name = p_member.display_name
  where shop_id = p_shop and id = p_id and deleted_at is null
  returning * into v_row;
  if not found then
    raise exception 'product_gone';
  end if;
  return v_row;
end
$$;

create function private.product_name(p_shop uuid, p_id text)
returns text
language sql
stable
set search_path = ''
as $$
  select name from public.products where shop_id = p_shop and id = p_id
$$;

-- Hängt ein Ergebnis von apply_stock an die Listen products/movements an.
create function private.collect_stock(p_data jsonb, p_result jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case
    when p_result is null then p_data
    else jsonb_set(
      jsonb_set(
        p_data,
        '{upsert,products}',
        coalesce(p_data #> '{upsert,products}', '[]'::jsonb) || jsonb_build_array(p_result -> 'product')
      ),
      '{upsert,movements}',
      coalesce(p_data #> '{upsert,movements}', '[]'::jsonb) || jsonb_build_array(p_result -> 'movement')
    )
  end
$$;

-- ---------------------------------------------------------------------------------------
-- Die Operationen
-- ---------------------------------------------------------------------------------------

create function private.dispatch(
  p_shop uuid,
  p_member public.members,
  p_op jsonb,
  p_skew interval
)
returns private.op_result
language plpgsql
set search_path = ''
as $$
declare
  v_kind text := p_op ->> 'kind';
  v_at timestamptz := private.op_time(p_op ->> 'clientAt', p_skew);
  v_res private.op_result;
  v_data jsonb := '{"upsert":{}}'::jsonb;
  v_product public.products;
  v_note public.notes;
  v_price public.supplier_prices;
  v_order public.orders;
  v_stock jsonb;
  v_entry jsonb;
  v_item jsonb;
  v_count int := 0;
  v_items jsonb := '[]'::jsonb;
  v_later int;
  v_entry_at timestamptz;
  v_ids text[];
  v_suppliers jsonb;
  v_patch jsonb;
  v_created int := 0;
  v_updated int := 0;
  v_stock_changed int := 0;
begin
  if coalesce((p_op ->> 'v')::int, 1) > 1 then
    raise exception 'update_required';
  end if;

  v_res.feed := true;
  v_res.resync := false;

  case v_kind

  -- Produkt anlegen. Anfangsbestand als Buchung „Anlage“ (zählt nicht in den Tagessummen).
  when 'product.create' then
    v_product := private.insert_product(p_shop, p_member, p_op -> 'product', 0, v_at);
    v_stock := null;
    if coalesce((p_op #>> '{product,stock}')::int, 0) <> 0 then
      v_stock := private.apply_stock(
        p_shop, p_member, v_product.id, 'set', (p_op #>> '{product,stock}')::int, 'anlage',
        null, p_op ->> 'movementId', v_at
      );
    end if;
    if v_stock is null then
      v_data := jsonb_set(v_data, '{upsert,products}', jsonb_build_array(private.product_json(v_product)));
    else
      v_data := private.collect_stock(v_data, v_stock);
    end if;
    v_suppliers := private.touch_suppliers(p_shop, array[v_product.supplier], v_at);
    if jsonb_array_length(v_suppliers) > 0 then
      v_data := jsonb_set(v_data, '{upsert,suppliers}', v_suppliers);
    end if;
    v_res.entity := 'product';
    v_res.entity_id := v_product.id;
    v_res.summary := jsonb_build_object('name', v_product.name);

  -- Felder ändern (Bearbeiten, Barcode, Angebot übernehmen). Nie der Bestand.
  when 'product.update' then
    v_patch := (p_op -> 'patch') - 'stock';
    v_product := private.patch_product(p_shop, p_member, p_op ->> 'id', v_patch, v_at);
    v_data := jsonb_set(v_data, '{upsert,products}', jsonb_build_array(private.product_json(v_product)));
    if v_patch ? 'supplier' then
      v_suppliers := private.touch_suppliers(p_shop, array[v_patch ->> 'supplier'], v_at);
      if jsonb_array_length(v_suppliers) > 0 then
        v_data := jsonb_set(v_data, '{upsert,suppliers}', v_suppliers);
      end if;
    end if;
    v_res.entity := 'product';
    v_res.entity_id := v_product.id;
    v_res.summary := jsonb_build_object(
      'name', v_product.name,
      'fields', (select coalesce(jsonb_agg(key), '[]'::jsonb) from jsonb_object_keys(v_patch) key)
    );
    -- Nur ein Barcode vergeben: kein Eintrag in der Aktivitätsliste.
    v_res.feed := not (v_patch ?& array['barcode'] and (select count(*) from jsonb_object_keys(v_patch)) = 1);

  when 'product.delete' then
    update public.products set deleted_at = v_at, updated_by = p_member.id,
      updated_by_name = p_member.display_name
    where shop_id = p_shop and id = p_op ->> 'id' and deleted_at is null
    returning * into v_product;
    if not found then
      raise exception 'product_gone';
    end if;
    with gone as (
      delete from public.supplier_prices
      where shop_id = p_shop and product_id = v_product.id
      returning id
    )
    select array_agg(id) into v_ids from gone;
    v_data := jsonb_build_object('remove', jsonb_build_object(
      'products', jsonb_build_array(v_product.id),
      'supplierPrices', to_jsonb(coalesce(v_ids, '{}'))
    ));
    v_res.entity := 'product';
    v_res.entity_id := v_product.id;
    v_res.summary := jsonb_build_object('name', v_product.name);

  when 'supplier.remember' then
    v_data := jsonb_set(
      v_data, '{upsert,suppliers}',
      private.touch_suppliers(p_shop, array[p_op ->> 'name'], v_at)
    );
    v_res.entity := 'supplier';
    v_res.summary := jsonb_build_object('name', btrim(p_op ->> 'name'));
    v_res.feed := false;

  when 'supplier.forget' then
    delete from public.suppliers
    where shop_id = p_shop and key = lower(btrim(p_op ->> 'name'));
    v_data := jsonb_build_object('remove', jsonb_build_object(
      'suppliers', jsonb_build_array(btrim(p_op ->> 'name'))
    ));
    v_res.entity := 'supplier';
    v_res.summary := jsonb_build_object('name', btrim(p_op ->> 'name'));
    v_res.feed := false;

  when 'note.create' then
    insert into public.notes (shop_id, id, title, body, created_at, updated_at, updated_by, updated_by_name)
    values (
      p_shop, p_op #>> '{note,id}', coalesce(p_op #>> '{note,title}', ''),
      coalesce(p_op #>> '{note,body}', ''), v_at, v_at, p_member.id, p_member.display_name
    )
    on conflict (shop_id, id) do nothing
    returning * into v_note;
    if not found then
      raise exception 'duplicate_note';
    end if;
    v_data := jsonb_set(v_data, '{upsert,notes}', jsonb_build_array(private.note_json(v_note)));
    v_res.entity := 'note';
    v_res.entity_id := v_note.id;
    v_res.summary := jsonb_build_object('title', v_note.title, 'body', left(v_note.body, 80));
    -- Eine leere neue Notiz ist noch nichts, was das Team wissen muss.
    v_res.feed := btrim(v_note.title) <> '' or btrim(v_note.body) <> '';

  when 'note.update' then
    update public.notes set
      title = coalesce(p_op #>> '{patch,title}', title),
      body = coalesce(p_op #>> '{patch,body}', body),
      updated_at = v_at,
      updated_by = p_member.id,
      updated_by_name = p_member.display_name
    where shop_id = p_shop and id = p_op ->> 'id'
    returning * into v_note;
    if not found then
      raise exception 'note_gone';
    end if;
    v_data := jsonb_set(v_data, '{upsert,notes}', jsonb_build_array(private.note_json(v_note)));
    v_res.entity := 'note';
    v_res.entity_id := v_note.id;
    v_res.summary := jsonb_build_object('title', v_note.title, 'body', left(v_note.body, 80));
    -- Autospeichern beim Tippen: nur ein Eintrag je Person und Notiz in 10 Minuten.
    v_res.feed := not exists (
      select 1 from public.activity a
      where a.shop_id = p_shop and a.entity = 'note' and a.entity_id = v_note.id
        and a.member_id = p_member.id and a.feed
        and a.created_at > now() - interval '10 minutes'
    );

  when 'note.delete' then
    delete from public.notes where shop_id = p_shop and id = p_op ->> 'id'
    returning * into v_note;
    if not found then
      raise exception 'note_gone';
    end if;
    v_data := jsonb_build_object('remove', jsonb_build_object('notes', jsonb_build_array(v_note.id)));
    v_res.entity := 'note';
    v_res.entity_id := v_note.id;
    v_res.summary := jsonb_build_object('title', v_note.title, 'body', left(v_note.body, 80));
    v_res.feed := btrim(v_note.title) <> '' or btrim(v_note.body) <> '';

  -- Angebot speichern. Die App schickt die fertige Zeile (normalisiert, ID schon gewählt).
  -- Gibt es für Produkt und Lieferant schon ein anderes Angebot, wird dieses aktualisiert.
  when 'price.upsert' then
    v_item := p_op -> 'price';
    if not exists (
      select 1 from public.products
      where shop_id = p_shop and id = v_item ->> 'productId' and deleted_at is null
    ) then
      raise exception 'product_gone';
    end if;
    begin
      insert into public.supplier_prices (
        shop_id, id, product_id, supplier, pack_price, pack_size, note, updated_at
      ) values (
        p_shop, v_item ->> 'id', v_item ->> 'productId', btrim(v_item ->> 'supplier'),
        (v_item ->> 'packPrice')::numeric, (v_item ->> 'packSize')::int,
        nullif(btrim(v_item ->> 'note'), ''), v_at
      )
      on conflict (shop_id, id) do update set
        product_id = excluded.product_id, supplier = excluded.supplier,
        pack_price = excluded.pack_price, pack_size = excluded.pack_size,
        note = excluded.note, updated_at = excluded.updated_at
      returning * into v_price;
      v_data := jsonb_set(v_data, '{upsert,supplierPrices}', jsonb_build_array(private.price_json(v_price)));
    exception when unique_violation then
      update public.supplier_prices set
        pack_price = (v_item ->> 'packPrice')::numeric,
        pack_size = (v_item ->> 'packSize')::int,
        note = nullif(btrim(v_item ->> 'note'), ''),
        updated_at = v_at
      where shop_id = p_shop and product_id = v_item ->> 'productId'
        and lower(supplier) = lower(btrim(v_item ->> 'supplier'))
      returning * into v_price;
      -- Das umbenannte Angebot geht im vorhandenen auf.
      delete from public.supplier_prices
      where shop_id = p_shop and id = v_item ->> 'id' and id <> v_price.id;
      v_data := jsonb_build_object(
        'upsert', jsonb_build_object('supplierPrices', jsonb_build_array(private.price_json(v_price))),
        'remove', jsonb_build_object('supplierPrices', jsonb_build_array(v_item ->> 'id'))
      );
    end;
    v_res.entity := 'price';
    v_res.entity_id := v_price.id;
    v_res.summary := jsonb_build_object(
      'productName', private.product_name(p_shop, v_price.product_id),
      'supplier', v_price.supplier,
      'packPrice', v_price.pack_price,
      'packSize', v_price.pack_size
    );

  when 'price.delete' then
    delete from public.supplier_prices where shop_id = p_shop and id = p_op ->> 'id'
    returning * into v_price;
    if not found then
      raise exception 'price_gone';
    end if;
    v_data := jsonb_build_object('remove', jsonb_build_object('supplierPrices', jsonb_build_array(v_price.id)));
    v_res.entity := 'price';
    v_res.entity_id := v_price.id;
    v_res.summary := jsonb_build_object(
      'productName', private.product_name(p_shop, v_price.product_id),
      'supplier', v_price.supplier
    );

  -- Bestand um ein Delta ändern. Zwei Handys, die gleichzeitig verkaufen, addieren sich.
  when 'stock.adjust', 'stock.set' then
    v_stock := private.apply_stock(
      p_shop, p_member, p_op ->> 'productId',
      case when v_kind = 'stock.adjust' then 'delta' else 'set' end,
      case when v_kind = 'stock.adjust' then (p_op ->> 'delta')::int else (p_op ->> 'value')::int end,
      p_op ->> 'reason', p_op ->> 'note', p_op ->> 'movementId', v_at
    );
    v_data := private.collect_stock(v_data, v_stock);
    v_res.entity := 'product';
    v_res.entity_id := p_op ->> 'productId';
    v_res.summary := jsonb_build_object(
      'name', private.product_name(p_shop, p_op ->> 'productId'),
      'reason', p_op ->> 'reason',
      'delta', coalesce((v_stock #>> '{movement,delta}')::int, 0),
      'after', (v_stock #>> '{movement,after}')::int,
      'note', p_op ->> 'note'
    );
    -- Hat sich nichts geändert (z. B. −1 bei 0), gibt es nichts zu melden.
    v_res.feed := v_stock is not null;

  -- Inventur. Je Produkt gilt: gezählter Wert plus alles, was nach dem Zählen auf dem Regal
  -- passiert ist (Verkäufe anderer Handys). Eine spätere Zählung desselben Produkts gewinnt.
  when 'count.finish' then
    for v_entry in select value from jsonb_array_elements(coalesce(p_op -> 'entries', '[]'::jsonb)) loop
      v_entry_at := private.op_time(coalesce(v_entry ->> 'countedAt', p_op ->> 'clientAt'), p_skew);
      continue when not exists (
        select 1 from public.products
        where shop_id = p_shop and id = v_entry ->> 'productId' and deleted_at is null
      );
      continue when exists (
        select 1 from public.movements
        where shop_id = p_shop and product_id = v_entry ->> 'productId'
          and reason = 'zaehlung' and occurred_at > v_entry_at
      );
      select coalesce(sum(delta), 0) into v_later from public.movements
      where shop_id = p_shop and product_id = v_entry ->> 'productId' and occurred_at > v_entry_at;
      v_stock := private.apply_stock(
        p_shop, p_member, v_entry ->> 'productId', 'set',
        greatest((v_entry ->> 'counted')::int + v_later, 0),
        'zaehlung', 'Inventur', v_entry ->> 'movementId', v_entry_at
      );
      continue when v_stock is null;
      v_data := private.collect_stock(v_data, v_stock);
      v_count := v_count + 1;
      if v_count <= 5 then
        v_items := v_items || jsonb_build_array(jsonb_build_object(
          'name', v_stock #>> '{product,name}',
          'delta', (v_stock #>> '{movement,delta}')::int
        ));
      end if;
    end loop;
    v_res.entity := 'count';
    v_res.summary := jsonb_build_object(
      'changed', v_count,
      'counted', jsonb_array_length(coalesce(p_op -> 'entries', '[]'::jsonb)),
      'items', v_items
    );

  when 'order.create' then
    insert into public.orders (
      shop_id, id, supplier, status, lines, created_at, created_by, created_by_name
    ) values (
      p_shop, p_op #>> '{order,id}', btrim(p_op #>> '{order,supplier}'), 'offen',
      coalesce(p_op #> '{order,lines}', '[]'::jsonb), v_at, p_member.id, p_member.display_name
    )
    on conflict (shop_id, id) do nothing
    returning * into v_order;
    if not found then
      raise exception 'duplicate_order';
    end if;
    v_data := jsonb_set(v_data, '{upsert,orders}', jsonb_build_array(private.order_json(v_order)));
    v_res.entity := 'order';
    v_res.entity_id := v_order.id;
    v_res.summary := jsonb_build_object(
      'supplier', v_order.supplier,
      'positions', jsonb_array_length(v_order.lines)
    );

  -- Wareneingang: bucht nur einmal, auch wenn beide Brüder gleichzeitig auf „Geliefert“ tippen.
  when 'order.receive' then
    update public.orders set
      status = 'geliefert', received_at = v_at, received_by = p_member.id,
      received_by_name = p_member.display_name
    where shop_id = p_shop and id = p_op ->> 'orderId' and status = 'offen'
    returning * into v_order;
    if not found then
      if exists (
        select 1 from public.orders where shop_id = p_shop and id = p_op ->> 'orderId'
      ) then
        raise exception 'already_received';
      end if;
      raise exception 'order_gone';
    end if;
    for v_item in select value from jsonb_array_elements(v_order.lines) loop
      continue when coalesce((v_item ->> 'quantity')::int, 0) <= 0;
      continue when not exists (
        select 1 from public.products
        where shop_id = p_shop and id = v_item ->> 'productId' and deleted_at is null
      );
      v_stock := private.apply_stock(
        p_shop, p_member, v_item ->> 'productId', 'delta', (v_item ->> 'quantity')::int,
        'lieferung', v_order.supplier, p_op #>> array['movementIds', v_item ->> 'productId'], v_at
      );
      v_data := private.collect_stock(v_data, v_stock);
    end loop;
    v_data := jsonb_set(v_data, '{upsert,orders}', jsonb_build_array(private.order_json(v_order)));
    v_res.entity := 'order';
    v_res.entity_id := v_order.id;
    v_res.summary := jsonb_build_object(
      'supplier', v_order.supplier,
      'positions', jsonb_array_length(v_order.lines)
    );

  when 'order.delete' then
    delete from public.orders where shop_id = p_shop and id = p_op ->> 'orderId'
    returning * into v_order;
    if not found then
      raise exception 'order_gone';
    end if;
    v_data := jsonb_build_object('remove', jsonb_build_object('orders', jsonb_build_array(v_order.id)));
    v_res.entity := 'order';
    v_res.entity_id := v_order.id;
    v_res.summary := jsonb_build_object('supplier', v_order.supplier, 'status', v_order.status);

  when 'shop.rename' then
    if p_member.role <> 'owner' then
      raise exception 'owner_only';
    end if;
    update public.shops set name = btrim(p_op ->> 'name') where id = p_shop;
    v_data := jsonb_build_object('shop', (select private.shop_json(s) from public.shops s where s.id = p_shop));
    v_res.entity := 'shop';
    v_res.summary := jsonb_build_object('name', btrim(p_op ->> 'name'));

  -- Import aus CSV und Demo-Sortiment: neue Produkte, geänderte Felder, neue Bestände.
  when 'bulk.import' then
    for v_entry in select value from jsonb_array_elements(coalesce(p_op -> 'creates', '[]'::jsonb)) loop
      if p_op ->> 'label' = 'demo' then
        -- Das Demo-Sortiment bringt seinen Bestand ohne Buchung mit (wie bisher).
        v_product := private.insert_product(
          p_shop, p_member, v_entry -> 'product', coalesce((v_entry #>> '{product,stock}')::int, 0), v_at
        );
        v_data := jsonb_set(
          v_data, '{upsert,products}',
          coalesce(v_data #> '{upsert,products}', '[]'::jsonb) || jsonb_build_array(private.product_json(v_product))
        );
      else
        v_product := private.insert_product(p_shop, p_member, v_entry -> 'product', 0, v_at);
        v_stock := null;
        if coalesce((v_entry #>> '{product,stock}')::int, 0) <> 0 then
          v_stock := private.apply_stock(
            p_shop, p_member, v_product.id, 'set', (v_entry #>> '{product,stock}')::int,
            'import', 'Import', v_entry ->> 'movementId', v_at
          );
          v_stock_changed := v_stock_changed + 1;
        end if;
        if v_stock is null then
          v_data := jsonb_set(
            v_data, '{upsert,products}',
            coalesce(v_data #> '{upsert,products}', '[]'::jsonb) || jsonb_build_array(private.product_json(v_product))
          );
        else
          v_data := private.collect_stock(v_data, v_stock);
        end if;
      end if;
      v_created := v_created + 1;
    end loop;

    for v_entry in select value from jsonb_array_elements(coalesce(p_op -> 'patches', '[]'::jsonb)) loop
      continue when not exists (
        select 1 from public.products
        where shop_id = p_shop and id = v_entry ->> 'id' and deleted_at is null
      );
      v_product := private.patch_product(
        p_shop, p_member, v_entry ->> 'id', (v_entry -> 'patch') - 'stock', v_at
      );
      v_data := jsonb_set(
        v_data, '{upsert,products}',
        coalesce(v_data #> '{upsert,products}', '[]'::jsonb) || jsonb_build_array(private.product_json(v_product))
      );
      v_updated := v_updated + 1;
    end loop;

    for v_entry in select value from jsonb_array_elements(coalesce(p_op -> 'stockSets', '[]'::jsonb)) loop
      continue when not exists (
        select 1 from public.products
        where shop_id = p_shop and id = v_entry ->> 'productId' and deleted_at is null
      );
      v_stock := private.apply_stock(
        p_shop, p_member, v_entry ->> 'productId', 'set', (v_entry ->> 'value')::int,
        'import', 'Import', v_entry ->> 'movementId', v_at
      );
      if v_stock is not null then
        v_stock_changed := v_stock_changed + 1;
        v_data := private.collect_stock(v_data, v_stock);
      end if;
    end loop;

    for v_item in select value from jsonb_array_elements(coalesce(p_op -> 'prices', '[]'::jsonb)) loop
      insert into public.supplier_prices (
        shop_id, id, product_id, supplier, pack_price, pack_size, note, updated_at
      ) values (
        p_shop, v_item ->> 'id', v_item ->> 'productId', btrim(v_item ->> 'supplier'),
        (v_item ->> 'packPrice')::numeric, (v_item ->> 'packSize')::int,
        nullif(btrim(v_item ->> 'note'), ''), v_at
      )
      on conflict do nothing
      returning * into v_price;
      if found then
        v_data := jsonb_set(
          v_data, '{upsert,supplierPrices}',
          coalesce(v_data #> '{upsert,supplierPrices}', '[]'::jsonb) || jsonb_build_array(private.price_json(v_price))
        );
      end if;
    end loop;

    v_suppliers := private.touch_suppliers(
      p_shop,
      array(select jsonb_array_elements_text(coalesce(p_op -> 'suppliers', '[]'::jsonb))),
      v_at
    );
    if jsonb_array_length(v_suppliers) > 0 then
      v_data := jsonb_set(v_data, '{upsert,suppliers}', v_suppliers);
    end if;

    v_res.entity := 'import';
    v_res.summary := jsonb_build_object(
      'label', coalesce(p_op ->> 'label', 'import'),
      'created', v_created,
      'updated', v_updated,
      'stockChanged', v_stock_changed
    );
    -- Große Importe nicht durch Realtime schieben: die Handys laden den Stand neu.
    if v_created + v_updated + v_stock_changed > 100 then
      v_res.resync := true;
      v_data := null;
    end if;

  -- Nur Playground: erfundener Verlauf für die Auswertung.
  when 'daily.replace' then
    if p_member.role <> 'owner' then
      raise exception 'owner_only';
    end if;
    delete from public.daily_stats where shop_id = p_shop;
    perform private.load_daily(p_shop, p_op -> 'daily');
    v_data := null;
    v_res.entity := 'daily';
    v_res.summary := '{}'::jsonb;
    v_res.feed := false;
    v_res.resync := true;

  else
    raise exception 'unknown_op';
  end case;

  v_res.data := v_data;
  return v_res;
end
$$;

-- Nimmt die Operationen eines Handys entgegen, in Reihenfolge, jede für sich (eine
-- fehlerhafte Operation bricht die anderen nicht ab). Antwort: Ergebnis je Operation und
-- alle Protokollzeilen nach p_after – damit holt das Handy im selben Aufruf auf.
create function public.apply_ops(
  p_shop uuid,
  p_ops jsonb,
  p_sent_at timestamptz,
  p_device text,
  p_after bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member public.members;
  v_op jsonb;
  v_results jsonb := '[]'::jsonb;
  v_res private.op_result;
  v_seq bigint;
  v_skew interval := now() - coalesce(p_sent_at, now());
  v_message text;
begin
  v_member := private.writer(p_shop);
  -- Schreibvorgänge eines Ladens nacheinander: lückenlose, geordnete activity.seq.
  perform 1 from public.shops where id = p_shop for update;

  if jsonb_typeof(p_ops) <> 'array' or jsonb_array_length(p_ops) > 200 then
    raise exception 'bad_request';
  end if;

  for v_op in select value from jsonb_array_elements(p_ops) loop
    select seq into v_seq from public.activity
    where shop_id = p_shop and op_id = v_op ->> 'opId';
    if found then
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'opId', v_op ->> 'opId', 'status', 'duplicate', 'seq', v_seq
      ));
      continue;
    end if;

    begin
      if coalesce(v_op ->> 'opId', '') = '' then
        raise exception 'bad_request';
      end if;
      v_res := private.dispatch(p_shop, v_member, v_op, v_skew);
      v_seq := private.emit(
        p_shop, v_member, v_op ->> 'opId', p_device, v_op ->> 'kind', v_res.entity,
        v_res.entity_id, v_res.summary, v_res.data, v_res.feed, v_res.resync
      );
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'opId', v_op ->> 'opId', 'status', 'ok', 'seq', v_seq
      ));
    exception when others then
      get stacked diagnostics v_message = message_text;
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'opId', v_op ->> 'opId', 'status', 'rejected', 'error', v_message
      ));
    end;
  end loop;

  return jsonb_build_object(
    'results', v_results,
    'seq', (select activity_seq from public.shops where id = p_shop),
    'activity', (
      select coalesce(jsonb_agg(private.activity_json(a) order by a.seq), '[]'::jsonb)
      from (
        select * from public.activity
        where shop_id = p_shop and seq > coalesce(p_after, 0)
        order by seq
        limit 500
      ) a
    )
  );
end
$$;

grant execute on function public.apply_ops(uuid, jsonb, timestamptz, text, bigint) to authenticated;
