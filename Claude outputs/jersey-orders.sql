-- Jersey orders: run once in Supabase (SQL Editor -> New query -> paste -> Run).
-- Safe to run more than once.

create table if not exists jersey_orders (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null,
  email text not null default '',
  phone text not null default '',
  notes text not null default '',
  -- One entry per item: style, style_other, color, size, back_name, sleeve_number
  items jsonb not null default '[]'::jsonb,
  paid boolean not null default false
);

create index if not exists jersey_orders_created_at_idx on jersey_orders (created_at desc);

-- Row level security on with no policies: only the server (service role key)
-- can read or write. Orders are never readable from the browser.
alter table jersey_orders enable row level security;

-- Added Dec 2026: how the customer wants to pay (Venmo, PayPal, Cash, Card).
alter table jersey_orders add column if not exists pay_method text not null default '';
