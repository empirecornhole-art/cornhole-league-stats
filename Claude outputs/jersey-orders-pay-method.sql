-- Run once in the leagues site's Supabase project (SQL Editor -> New query -> paste -> Run)
-- BEFORE pushing the "how would you like to pay" change. Safe to run more than once.
alter table jersey_orders add column if not exists pay_method text not null default '';
