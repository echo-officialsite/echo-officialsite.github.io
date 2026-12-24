-- Isolated PostgreSQL only. Run schema.proposal.sql FIRST in the disposable DB.
-- The whole test uses fake digests and rolls back; never run against production.
begin;
do $$
begin
  if has_schema_privilege('anon','echo_anonymous_beta_preview','USAGE') or has_schema_privilege('authenticated','echo_anonymous_beta_preview','USAGE') then raise exception 'unexpected public schema USAGE'; end if;
  if has_table_privilege('service_role','echo_anonymous_beta_preview.applications','SELECT,INSERT,UPDATE,DELETE') then raise exception 'unexpected direct service table grant'; end if;
  if has_function_privilege('anon','echo_anonymous_beta_preview.submit(text,bytea)','EXECUTE') or has_function_privilege('authenticated','echo_anonymous_beta_preview.status(text,bytea)','EXECUTE') then raise exception 'unexpected public RPC grant'; end if;
  if has_function_privilege('service_role','echo_anonymous_beta_preview.admin_decide(text,text)','EXECUTE') then raise exception 'unexpected admin RPC grant'; end if;
  if not exists(select 1 from pg_class where oid='echo_anonymous_beta_preview.applications'::regclass and relrowsecurity) then raise exception 'RLS missing'; end if;
end $$;
-- Exercise the denial itself, not just ACL metadata. Every statement must raise insufficient_privilege.
set local role anon;
do $$
declare stmt text;
begin
  if current_user<>'anon' then raise exception 'anon role not active'; end if;
  foreach stmt in array array[
    'select id from echo_anonymous_beta_preview.applications',
    'insert into echo_anonymous_beta_preview.applications(id,proof) values(repeat(''a'',32),decode(repeat(''11'',32),''hex''))',
    'select echo_anonymous_beta_preview.submit(repeat(''a'',32),decode(repeat(''11'',32),''hex''))',
    'select echo_anonymous_beta_preview.status(repeat(''a'',32),decode(repeat(''11'',32),''hex''))',
    'select echo_anonymous_beta_preview.issue(repeat(''a'',32),decode(repeat(''11'',32),''hex''),decode(repeat(''22'',32),''hex''))',
    'select echo_anonymous_beta_preview.redeem(repeat(''a'',32),decode(repeat(''11'',32),''hex''),decode(repeat(''22'',32),''hex''))',
    'select echo_anonymous_beta_preview.admin_decide(repeat(''a'',32),''approved'')'
  ] loop
    begin execute stmt; raise exception 'anon unexpectedly succeeded'; exception when insufficient_privilege then null; end;
  end loop;
end $$;
reset role;
set local role authenticated;
do $$
declare stmt text;
begin
  if current_user<>'authenticated' then raise exception 'authenticated role not active'; end if;
  foreach stmt in array array[
    'select id from echo_anonymous_beta_preview.applications',
    'insert into echo_anonymous_beta_preview.applications(id,proof) values(repeat(''a'',32),decode(repeat(''11'',32),''hex''))',
    'select echo_anonymous_beta_preview.submit(repeat(''a'',32),decode(repeat(''11'',32),''hex''))',
    'select echo_anonymous_beta_preview.status(repeat(''a'',32),decode(repeat(''11'',32),''hex''))',
    'select echo_anonymous_beta_preview.issue(repeat(''a'',32),decode(repeat(''11'',32),''hex''),decode(repeat(''22'',32),''hex''))',
    'select echo_anonymous_beta_preview.redeem(repeat(''a'',32),decode(repeat(''11'',32),''hex''),decode(repeat(''22'',32),''hex''))',
    'select echo_anonymous_beta_preview.admin_decide(repeat(''a'',32),''approved'')'
  ] loop
    begin execute stmt; raise exception 'authenticated unexpectedly succeeded'; exception when insufficient_privilege then null; end;
  end loop;
end $$;
reset role;
set local role service_role;
do $$
declare stmt text;
begin
  if current_user<>'service_role' then raise exception 'service role not active'; end if;
  foreach stmt in array array[
    'select id from echo_anonymous_beta_preview.applications',
    'insert into echo_anonymous_beta_preview.applications(id,proof) values(repeat(''a'',32),decode(repeat(''11'',32),''hex''))',
    'update echo_anonymous_beta_preview.applications set state=''approved''',
    'delete from echo_anonymous_beta_preview.applications',
    'update echo_anonymous_beta_preview.campaign set enabled=true',
    'select echo_anonymous_beta_preview.admin_decide(repeat(''a'',32),''approved'')'
  ] loop
    begin execute stmt; raise exception 'service_role unexpectedly succeeded'; exception when insufficient_privilege then null; end;
  end loop;
end $$;
reset role;
set local role service_role;
do $$
begin
  if echo_anonymous_beta_preview.submit(repeat('1',32),decode(repeat('a1',32),'hex')) then raise exception 'campaign started while disabled'; end if;
end $$;
reset role;
update echo_anonymous_beta_preview.campaign set enabled=true,max_applications=2,max_approved=1 where singleton;
set local role service_role;
do $$
declare p bytea:=decode(repeat('a1',32),'hex'); i bytea:=decode(repeat('b2',32),'hex');
begin
  if not echo_anonymous_beta_preview.submit(repeat('1',32),p) then raise exception 'submit failed'; end if;
  if echo_anonymous_beta_preview.submit(repeat('1',32),p) then raise exception 'duplicate accepted'; end if;
  if echo_anonymous_beta_preview.status(repeat('1',32),p)->>'status' is distinct from 'pending' then raise exception 'wrong pending status'; end if;
  if echo_anonymous_beta_preview.status(repeat('1',32),i) is not null then raise exception 'wrong proof accepted'; end if;
  if echo_anonymous_beta_preview.issue(repeat('1',32),p,i) then raise exception 'pending issue allowed'; end if;
  if not echo_anonymous_beta_preview.submit(repeat('2',32),p) then raise exception 'second submit failed'; end if;
  if echo_anonymous_beta_preview.submit(repeat('3',32),p) then raise exception 'quota bypass'; end if;
end $$;
reset role;
do $$
begin
  if not echo_anonymous_beta_preview.admin_decide(repeat('1',32),'approved') then raise exception 'approval failed'; end if;
  if echo_anonymous_beta_preview.admin_decide(repeat('2',32),'approved') then raise exception 'approval quota bypass'; end if;
  if not echo_anonymous_beta_preview.admin_decide(repeat('2',32),'rejected') then raise exception 'rejection failed'; end if;
end $$;
set local role service_role;
do $$
declare p bytea:=decode(repeat('a1',32),'hex'); i bytea:=decode(repeat('b2',32),'hex');
begin
  if not echo_anonymous_beta_preview.issue(repeat('1',32),p,i) then raise exception 'issue failed'; end if;
  if echo_anonymous_beta_preview.issue(repeat('1',32),p,p) then raise exception 'duplicate issue allowed'; end if;
  if echo_anonymous_beta_preview.redeem(repeat('1',32),p,p) then raise exception 'wrong invitation accepted'; end if;
  if not echo_anonymous_beta_preview.redeem(repeat('1',32),p,i) then raise exception 'redeem failed'; end if;
  if echo_anonymous_beta_preview.redeem(repeat('1',32),p,i) then raise exception 'replay accepted'; end if;
  if echo_anonymous_beta_preview.issue(repeat('1',32),p,i) then raise exception 'issue after redeem allowed'; end if;
  if echo_anonymous_beta_preview.status(repeat('1',32),p)->>'invitation' is distinct from 'used' then raise exception 'wrong invitation status'; end if;
  if echo_anonymous_beta_preview.status(repeat('2',32),p)->>'status' is distinct from 'rejected' then raise exception 'wrong rejection status'; end if;
end $$;
reset role;
update echo_anonymous_beta_preview.applications set expires_at=now()-interval '1 second' where id=repeat('2',32);
set local role service_role;
do $$
begin
  if echo_anonymous_beta_preview.status(repeat('2',32),decode(repeat('a1',32),'hex')) is not null then raise exception 'expired row disclosed'; end if;
end $$;
reset role;
update echo_anonymous_beta_preview.campaign set enabled=false where singleton;
set local role service_role;
do $$
begin
  if echo_anonymous_beta_preview.status(repeat('1',32),decode(repeat('a1',32),'hex')) is not null then raise exception 'paused status disclosed'; end if;
end $$;
reset role;
rollback;
