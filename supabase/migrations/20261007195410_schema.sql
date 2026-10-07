-- SpätiStock: Mandanten (Läden), Mitglieder und die Daten eines Ladens.
--
-- Grundsätze:
-- * Ein Laden ist ein Mandant. Jede Datenzeile trägt shop_id, gelesen wird nur über RLS
--   (Mitgliedschaft). Geschrieben wird ausschließlich über SECURITY-DEFINER-Funktionen
--   (apply_ops und die Team-Funktionen) – es gibt keine INSERT/UPDATE/DELETE-Rechte.
-- * Die IDs der App (p_…, m_…, o_…) bleiben Text. Primärschlüssel ist (shop_id, id), damit
--   dieselbe Sicherung in mehrere Läden importiert werden kann (Playground + echt).
-- * activity ist Änderungsprotokoll, Aktivitätsliste und Doppelbuchungsschutz in einem.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------------------
-- Läden und Mitglieder
-- ---------------------------------------------------------------------------------------

create table public.shops (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  timezone text not null default 'Europe/Berlin',
  -- Premium gilt bis einschließlich dieses Tages (Ortszeit des Ladens). Setzt der Betreiber.
  premium_until date,
  -- „Premium (kostenlos)“: nur die Anzeige, Rechte wie Premium.
  complimentary boolean not null default false,
  -- Mehr Subkonten als das Paket vorsieht („3 oder mehr“). null = Standard des Pakets.
  member_limit_override int check (member_limit_override >= 0),
  -- Lückenloser Zähler für activity.seq, je Laden.
  activity_seq bigint not null default 0,
  created_at timestamptz not null default now()
);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops on delete cascade,
  user_id uuid references auth.users on delete set null,
  role text not null check (role in ('owner', 'member')),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  -- Namensraum für interne Barcodes (2 + Slot + Zähler). Inhaber 0. Bleibt nach dem
  -- Entfernen belegt, damit vergebene Barcodes eindeutig bleiben.
  slot smallint not null check (slot between 0 and 99),
  joined_at timestamptz not null default now(),
  removed_at timestamptz,
  -- Bis hierhin hat das Mitglied die Aktivitätsliste gesehen (Zähler „neu“).
  last_seen_seq bigint not null default 0,
  unique (shop_id, slot)
);
-- Ein Konto gehört zu genau einem Laden (v1).
create unique index members_one_shop_per_user on public.members (user_id)
  where removed_at is null and user_id is not null;
create unique index members_one_owner on public.members (shop_id)
  where role = 'owner' and removed_at is null;
create index members_shop on public.members (shop_id);

create table public.invites (
  -- 8 Zeichen Crockford-Base32 (ohne I, L, O, U), angezeigt als K7QX-M2PD.
  code text primary key check (code ~ '^[0-9A-HJKMNP-TV-Z]{8}$'),
  shop_id uuid not null references public.shops on delete cascade,
  created_by uuid not null references public.members on delete cascade,
  expires_at timestamptz not null default now() + interval '7 days',
  max_uses int not null default 1 check (max_uses >= 1),
  uses int not null default 0,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index invites_shop on public.invites (shop_id);

-- ---------------------------------------------------------------------------------------
-- Daten eines Ladens (Spiegel von lib/types.ts)
-- ---------------------------------------------------------------------------------------

create table public.products (
  shop_id uuid not null references public.shops on delete cascade,
  id text not null,
  name text not null,
  category text not null,
  unit text not null,
  barcode text,
  stock int not null default 0 check (stock >= 0),
  min_stock int not null default 0,
  par_level int not null default 0,
  pack_size int not null default 1,
  purchase_price numeric not null default 0,
  sales_price numeric not null default 0,
  deposit numeric not null default 0,
  supplier text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.members on delete set null,
  updated_by_name text,
  -- Weich gelöscht: Buchungen und Tageswerte bleiben für den Betreiber erhalten, die App
  -- sieht das Produkt (wie heute) nicht mehr.
  deleted_at timestamptz,
  primary key (shop_id, id)
);
create index products_updated_by on public.products (updated_by);

create table public.movements (
  shop_id uuid not null references public.shops on delete cascade,
  id text not null,
  product_id text not null,
  product_name text not null,
  delta int not null,
  before int not null,
  after int not null,
  reason text not null check (
    reason in ('verkauf', 'lieferung', 'zaehlung', 'schwund', 'korrektur', 'anlage', 'import')
  ),
  note text,
  -- = Movement.createdAt der App, um die Uhrabweichung des Handys korrigiert.
  occurred_at timestamptz not null,
  member_id uuid references public.members on delete set null,
  actor_name text,
  primary key (shop_id, id)
);
create index movements_product_time on public.movements (shop_id, product_id, occurred_at);
create index movements_time on public.movements (shop_id, occurred_at desc);
create index movements_member on public.movements (member_id);

create table public.orders (
  shop_id uuid not null references public.shops on delete cascade,
  id text not null,
  supplier text not null,
  status text not null check (status in ('offen', 'geliefert')),
  -- OrderLine[] wie in der App (Schnappschuss von Name, Einheit, Preis).
  lines jsonb not null,
  created_at timestamptz not null,
  received_at timestamptz,
  created_by uuid references public.members on delete set null,
  created_by_name text,
  received_by uuid references public.members on delete set null,
  received_by_name text,
  primary key (shop_id, id)
);
create index orders_created_by on public.orders (created_by);
create index orders_received_by on public.orders (received_by);

create table public.supplier_prices (
  shop_id uuid not null references public.shops on delete cascade,
  id text not null,
  product_id text not null,
  supplier text not null,
  pack_price numeric not null,
  pack_size int not null,
  note text,
  updated_at timestamptz not null,
  primary key (shop_id, id)
);
-- Ein Angebot je Produkt und Lieferant – auch wenn zwei Handys offline gleichzeitig anlegen.
create unique index supplier_prices_one_per_supplier
  on public.supplier_prices (shop_id, product_id, lower(supplier));

create table public.suppliers (
  shop_id uuid not null references public.shops on delete cascade,
  name text not null,
  key text generated always as (lower(btrim(name))) stored,
  last_used_at timestamptz not null,
  primary key (shop_id, key)
);

create table public.notes (
  shop_id uuid not null references public.shops on delete cascade,
  id text not null,
  title text not null default '',
  body text not null default '',
  created_at timestamptz not null,
  updated_at timestamptz not null,
  updated_by uuid references public.members on delete set null,
  updated_by_name text,
  primary key (shop_id, id)
);
create index notes_updated_by on public.notes (updated_by);

-- Tagessummen wie lib/daily.ts (DayStat), unbegrenzt. Tag in der Zeitzone des Ladens.
create table public.daily_stats (
  shop_id uuid not null references public.shops on delete cascade,
  day date not null,
  product_id text not null,
  sold int not null default 0,
  minus int not null default 0,
  shrink int not null default 0,
  count_loss int not null default 0,
  delivered int not null default 0,
  plus int not null default 0,
  count_gain int not null default 0,
  primary key (shop_id, day, product_id)
);

create table public.activity (
  shop_id uuid not null references public.shops on delete cascade,
  seq bigint not null,
  op_id text,
  device_id text,
  member_id uuid references public.members on delete set null,
  actor_name text not null,
  kind text not null,
  entity text,
  entity_id text,
  -- Strukturierte Angaben; den deutschen Text baut die App (lib/cloud/activityText.ts).
  summary jsonb not null default '{}'::jsonb,
  -- Geänderte Zeilen im Format der App: {upsert:{products:[…]…}, remove:{…}, shop, members}
  data jsonb,
  -- Großer Umbau (Import, Sicherung, Zurücksetzen): Handys laden den ganzen Stand neu.
  resync boolean not null default false,
  -- false = erscheint nicht in der Aktivitätsliste (z. B. Notiz-Autospeichern).
  feed boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (shop_id, seq)
);
create unique index activity_op on public.activity (shop_id, op_id) where op_id is not null;
create index activity_member on public.activity (member_id);
create index activity_created on public.activity (created_at);

-- ---------------------------------------------------------------------------------------
-- Rechte: Lesen über RLS, Schreiben nur über Funktionen
-- ---------------------------------------------------------------------------------------

create function private.is_member(p_shop uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.members
    where shop_id = p_shop and user_id = (select auth.uid()) and removed_at is null
  )
$$;

create function private.is_owner(p_shop uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.members
    where shop_id = p_shop and user_id = (select auth.uid()) and removed_at is null
      and role = 'owner'
  )
$$;

revoke all on function private.is_member(uuid), private.is_owner(uuid) from public;
grant execute on function private.is_member(uuid), private.is_owner(uuid) to authenticated;

alter table public.shops enable row level security;
alter table public.members enable row level security;
alter table public.invites enable row level security;
alter table public.products enable row level security;
alter table public.movements enable row level security;
alter table public.orders enable row level security;
alter table public.supplier_prices enable row level security;
alter table public.suppliers enable row level security;
alter table public.notes enable row level security;
alter table public.daily_stats enable row level security;
alter table public.activity enable row level security;

create policy member_read on public.shops for select to authenticated
  using ((select private.is_member(id)));
create policy member_read on public.members for select to authenticated
  using ((select private.is_member(shop_id)));
create policy owner_read on public.invites for select to authenticated
  using ((select private.is_owner(shop_id)));
create policy member_read on public.products for select to authenticated
  using ((select private.is_member(shop_id)));
create policy member_read on public.movements for select to authenticated
  using ((select private.is_member(shop_id)));
create policy member_read on public.orders for select to authenticated
  using ((select private.is_member(shop_id)));
create policy member_read on public.supplier_prices for select to authenticated
  using ((select private.is_member(shop_id)));
create policy member_read on public.suppliers for select to authenticated
  using ((select private.is_member(shop_id)));
create policy member_read on public.notes for select to authenticated
  using ((select private.is_member(shop_id)));
create policy member_read on public.daily_stats for select to authenticated
  using ((select private.is_member(shop_id)));
create policy member_read on public.activity for select to authenticated
  using ((select private.is_member(shop_id)));

revoke all on all tables in schema public from anon, authenticated;
grant select on
  public.shops, public.members, public.invites, public.products, public.movements,
  public.orders, public.supplier_prices, public.suppliers, public.notes, public.daily_stats,
  public.activity
to authenticated;

-- Funktionen sind in Postgres standardmäßig für PUBLIC ausführbar (globale Voreinstellung,
-- die eine Einstellung je Schema nicht aufheben kann). Für alle künftigen Funktionen
-- zurücknehmen; jede API-Funktion bekommt ihr Recht ausdrücklich. Die letzte Migration
-- (grants) prüft das noch einmal für alle Funktionen.
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon, authenticated;

-- Live-Sync: Handys abonnieren nur neue activity-Zeilen ihres Ladens.
alter publication supabase_realtime add table public.activity;
