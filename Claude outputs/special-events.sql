-- Special events (one-off tournaments, charity nights, special blind draws) with their
-- own recaps and photos: run once in Supabase
-- (SQL Editor -> New query -> paste -> Run). Safe to run more than once.
--
-- These are separate from the weekly league: nothing here touches events, standings,
-- week_recaps or week_media.

-- One row per special event. The recap text is the same plain text with emoji headings
-- that the weekly recaps use. Drafts are admin-only; published ones show on the site
-- under Recaps -> Special events.
create table if not exists special_events (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  event_date date not null,
  location text not null default '',
  format text not null default '',
  body text not null default '',
  excerpt text not null default '',
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists special_events_date_idx on special_events (event_date desc);
alter table special_events enable row level security;
-- No policies on purpose: the site reads and writes through the server with the
-- service role key, same as the other admin tables.

-- Photos for each special event. Files live in the same public Vercel Blob store as the
-- weekly photos; this just remembers what belongs to which event.
create table if not exists special_event_media (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references special_events(id) on delete cascade,
  kind text not null check (kind in ('photo', 'video')),
  url text not null,
  pathname text not null,
  caption text not null default '',
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists special_event_media_event_idx on special_event_media (event_id, sort_order);
alter table special_event_media enable row level security;
