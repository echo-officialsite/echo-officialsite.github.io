-- OFFLINE PROPOSAL ONLY. Not a migration; never run against production.
-- Requires PostgreSQL and Supabase-style roles for an isolated test.
-- Do not expose this schema through PostgREST/Data API. Gateway must use a private DB connection.
-- No email, names, Discord, hardware IDs, IPs, raw secrets, or download URLs stored here.
begin;
create schema echo_anonymous_beta_preview;
revoke all on schema echo_anonymous_beta_preview from public, anon, authenticated, service_role;
grant usage on schema echo_anonymous_beta_preview to service_role;
create table echo_anonymous_beta_preview.campaign (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false,
  max_applications integer not null check(max_applications between 1 and 1000),
  max_approved integer not null check(max_approved between 1 and max_applications),
  accepted integer not null default 0 check(accepted >= 0),
  approved integer not null default 0 check(approved >= 0 and approved <= accepted)
);
insert into echo_anonymous_beta_preview.campaign (max_applications,max_approved) values(25,10);
create table echo_anonymous_beta_preview.applications (
  id text primary key check(id ~ '^[0-9a-f]{32}$'),
  proof bytea not null check(octet_length(proof)=32),
  state text not null default 'pending' check(state in ('pending','approved','rejected')),
  expires_at timestamptz not null default (now()+interval '24 hours'),
  invitation_proof bytea check(invitation_proof is null or octet_length(invitation_proof)=32),
  invitation_expires_at timestamptz,
  redeemed boolean not null default false,
  check((invitation_proof is null)=(invitation_expires_at is null)),
  check(not redeemed or (invitation_proof is null and state='approved'))
);
alter table echo_anonymous_beta_preview.campaign enable row level security;
alter table echo_anonymous_beta_preview.applications enable row level security;
revoke all on all tables in schema echo_anonymous_beta_preview from public, anon, authenticated, service_role;
-- No RLS policies and no underlying table grants. Only narrowly scoped, explicitly granted functions.
-- Definer owner must remain the controlled migration/admin role, not the gateway role.
-- Function arguments are digest bytes calculated inside the future gateway from the raw POST-body secret.
create function echo_anonymous_beta_preview.submit(p_id text,p_proof bytea)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare c echo_anonymous_beta_preview.campaign%rowtype;
begin
  if p_id is null or p_id !~ '^[0-9a-f]{32}$' or p_proof is null or octet_length(p_proof)<>32 then return false; end if;
  select * into c from echo_anonymous_beta_preview.campaign where singleton for update;
  if not found or not c.enabled or c.accepted>=c.max_applications then return false; end if;
  insert into echo_anonymous_beta_preview.applications(id,proof) values(p_id,p_proof) on conflict do nothing;
  if not found then return false; end if;
  update echo_anonymous_beta_preview.campaign set accepted=accepted+1 where singleton;
  return true;
end; $$;
create function echo_anonymous_beta_preview.status(p_id text,p_proof bytea)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare a echo_anonymous_beta_preview.applications%rowtype;
begin
  if p_id is null or p_id !~ '^[0-9a-f]{32}$' or p_proof is null or octet_length(p_proof)<>32 then return null; end if;
  perform 1 from echo_anonymous_beta_preview.campaign where singleton and enabled for share;
  if not found then return null; end if;
  select * into a from echo_anonymous_beta_preview.applications where id=p_id and proof=p_proof and expires_at>clock_timestamp();
  if not found then return null; end if;
  return jsonb_build_object('status',a.state,'invitation',case when a.redeemed then 'used' when a.invitation_expires_at>clock_timestamp() then 'issued' else 'none' end);
end; $$;
create function echo_anonymous_beta_preview.issue(p_id text,p_proof bytea,p_invitation bytea)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
begin
  if p_id is null or p_id !~ '^[0-9a-f]{32}$' or p_proof is null or octet_length(p_proof)<>32 or p_invitation is null or octet_length(p_invitation)<>32 then return false; end if;
  -- Share the campaign lock so emergency pause and issue/redeem cannot race.
  perform 1 from echo_anonymous_beta_preview.campaign where singleton and enabled for share;
  if not found then return false; end if;
  update echo_anonymous_beta_preview.applications set invitation_proof=p_invitation, invitation_expires_at=least(expires_at,clock_timestamp()+interval '15 minutes')
    where id=p_id and proof=p_proof and state='approved' and not redeemed and expires_at>clock_timestamp()
      and (invitation_expires_at is null or invitation_expires_at<=clock_timestamp());
  return found;
end; $$;
create function echo_anonymous_beta_preview.redeem(p_id text,p_proof bytea,p_invitation bytea)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
begin
  if p_id is null or p_id !~ '^[0-9a-f]{32}$' or p_proof is null or octet_length(p_proof)<>32 or p_invitation is null or octet_length(p_invitation)<>32 then return false; end if;
  perform 1 from echo_anonymous_beta_preview.campaign where singleton and enabled for share;
  if not found then return false; end if;
  update echo_anonymous_beta_preview.applications set redeemed=true,invitation_proof=null,invitation_expires_at=null
    where id=p_id and proof=p_proof and invitation_proof=p_invitation and invitation_expires_at>clock_timestamp()
      and state='approved' and not redeemed and expires_at>clock_timestamp();
  return found;
end; $$;
-- Manual operation in owner's private database session, never available to public/gateway roles.
create function echo_anonymous_beta_preview.admin_decide(p_id text,p_decision text)
returns boolean language plpgsql security invoker set search_path=pg_catalog as $$
declare c echo_anonymous_beta_preview.campaign%rowtype;
begin
  if p_decision is null or p_decision not in ('approved','rejected') then return false; end if;
  select * into c from echo_anonymous_beta_preview.campaign where singleton for update;
  if not found or not c.enabled or (p_decision='approved' and c.approved>=c.max_approved) then return false; end if;
  update echo_anonymous_beta_preview.applications set state=p_decision where id=p_id and state='pending' and expires_at>clock_timestamp();
  if not found then return false; end if;
  if p_decision='approved' then update echo_anonymous_beta_preview.campaign set approved=approved+1 where singleton; end if;
  return true;
end; $$;
-- Default EXECUTE privileges include PUBLIC. Revoke explicitly in the same transaction before any commit.
revoke all on all functions in schema echo_anonymous_beta_preview from public, anon, authenticated, service_role;
grant execute on function echo_anonymous_beta_preview.submit(text,bytea),
  echo_anonymous_beta_preview.status(text,bytea),
  echo_anonymous_beta_preview.issue(text,bytea,bytea),
  echo_anonymous_beta_preview.redeem(text,bytea,bytea) to service_role;
-- Leave disabled, no public API schema exposure, no scheduled job, no gateway, no admin grants.
commit;
