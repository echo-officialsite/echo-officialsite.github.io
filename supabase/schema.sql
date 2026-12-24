-- Выполнить один раз в SQL Editor нового проекта Supabase.
begin;
create table if not exists public.beta_applications (
  user_id uuid primary key references auth.users(id) on delete cascade,
  discord text not null check (discord ~ '^[A-Za-z0-9_.]{2,32}$'),
  consent boolean not null check (consent = true),
  created_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending','approved','rejected'))
);
create table if not exists public.echo_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.beta_applications enable row level security;
alter table public.echo_admins enable row level security;
revoke all on public.beta_applications, public.echo_admins from public, anon, authenticated;
grant select, delete on public.beta_applications to authenticated;
grant insert (user_id, discord, consent) on public.beta_applications to authenticated;
grant update (status) on public.beta_applications to authenticated;
grant select on public.echo_admins to authenticated;
create policy "admin can read own membership" on public.echo_admins for select to authenticated using ((select auth.uid()) = user_id);
create policy "read own or admin" on public.beta_applications for select to authenticated using (
    (select auth.uid()) = user_id or exists(select 1 from public.echo_admins a where a.user_id=(select auth.uid()))
);
create policy "apply as self" on public.beta_applications for insert to authenticated with check ((select auth.uid()) = user_id and consent and status = 'pending');
create policy "cancel own" on public.beta_applications for delete to authenticated using ((select auth.uid()) = user_id);
create policy "admin can update status" on public.beta_applications for update to authenticated
using (exists(select 1 from public.echo_admins a where a.user_id=(select auth.uid())))
with check (exists(select 1 from public.echo_admins a where a.user_id=(select auth.uid())));
commit;
-- После первого входа владельца: в Authentication > Users скопируйте UUID
-- своего аккаунта. Добавьте его вручную в SQL Editor:
-- insert into public.echo_admins(user_id) values ('<UUID>') on conflict do nothing;
