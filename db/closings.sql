-- Sea Yachts closing desk. Run once in Supabase: SQL Editor > New query > paste > Run.
-- Safe to run again. It only adds new tables; inquiries and deals are not touched.

create table if not exists public.closings (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique default ('SY-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))),
  token text not null unique default (replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  stage text not null default 'new'
    check (stage in ('new','agreement','deposit','survey','title','ready','closed','cancelled')),
  boat text not null,
  length_ft numeric check (length_ft is null or length_ft > 0),
  hin text, location text,
  buyer_name text, buyer_email text, buyer_phone text, buyer_address text,
  seller_name text, seller_email text, seller_phone text, seller_address text,
  price numeric not null default 0 check (price >= 0),
  deposit numeric not null default 0 check (deposit >= 0),
  payoff numeric not null default 0 check (payoff >= 0),
  sales_tax numeric not null default 0 check (sales_tax >= 0),
  other_fees numeric not null default 0 check (other_fees >= 0),
  fee_if_fails numeric not null default 0 check (fee_if_fails >= 0),
  fee_payer text not null default 'split' check (fee_payer in ('buyer','seller','split')),
  lender text,
  survey_by date, accept_by date, closing_on date,
  checklist jsonb not null default '{}'::jsonb,
  customer_note text,
  notes text
);

-- Money in and out of trust for each closing. Entries are never edited or
-- deleted: a mistake is marked void, with a reason, and entered again.
create table if not exists public.closing_money (
  id uuid primary key default gen_random_uuid(),
  closing_id uuid not null references public.closings(id) on delete restrict,
  created_at timestamptz not null default now(),
  on_date date not null default current_date,
  direction text not null check (direction in ('in','out')),
  party text not null,
  what text not null,
  amount numeric not null check (amount > 0),
  voided_at timestamptz,
  void_reason text
);
create index if not exists closing_money_closing on public.closing_money(closing_id);

alter table public.closings enable row level security;
alter table public.closing_money enable row level security;

-- Only Garry's own sign-in can see or change these. Nobody else, signed in or not.
revoke all on public.closings, public.closing_money from anon, authenticated;
grant select, insert, update on public.closings to authenticated;
grant select, insert on public.closing_money to authenticated;
grant update (voided_at, void_reason) on public.closing_money to authenticated;

drop policy if exists "owner only" on public.closings;
create policy "owner only" on public.closings for all to authenticated
  using (lower(auth.jwt() ->> 'email') = 'garry@seayachts.net')
  with check (lower(auth.jwt() ->> 'email') = 'garry@seayachts.net');
drop policy if exists "owner only" on public.closing_money;
create policy "owner only" on public.closing_money for all to authenticated
  using (lower(auth.jwt() ->> 'email') = 'garry@seayachts.net')
  with check (lower(auth.jwt() ->> 'email') = 'garry@seayachts.net');

-- The buyer's and seller's status page. Needs the long private code in their
-- link, and gives back only progress: no names, prices, emails or amounts.
create or replace function public.closing_status(p_token text)
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'ref', c.ref, 'boat', c.boat, 'stage', c.stage,
    'survey_by', c.survey_by, 'accept_by', c.accept_by, 'closing_on', c.closing_on,
    'note', c.customer_note, 'updated_at', c.updated_at)
  from public.closings c
  where length(p_token) = 64 and c.token = p_token
$$;
revoke all on function public.closing_status(text) from public;
grant execute on function public.closing_status(text) to anon, authenticated;
