-- Keep existing module and role policies intact. This adds a read-only escape
-- hatch for authenticated Master/Super Admins across the IMS public schema.
begin;

create schema if not exists ims_private;
revoke all on schema ims_private from public, anon, authenticated;
grant usage on schema ims_private to authenticated;

create or replace function ims_private.is_master_or_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.employees as employee
    join public.roles as role on role.id = employee.role_id
    where employee.id = auth.uid()
      and employee.is_active is true
      and lower(btrim(role.name)) in ('master admin', 'super admin')
  );
$function$;

revoke all on function ims_private.is_master_or_super_admin() from public, anon;
grant execute on function ims_private.is_master_or_super_admin() to authenticated;

do $migration$
declare
  table_record record;
begin
  for table_record in
    select namespace.nspname as schema_name, relation.relname as table_name
    from pg_class as relation
    join pg_namespace as namespace on namespace.oid = relation.relnamespace
    where namespace.nspname = 'public'
      and relation.relkind in ('r', 'p')
    order by relation.relname
  loop
    execute format(
      'alter table %I.%I enable row level security',
      table_record.schema_name,
      table_record.table_name
    );
    execute format(
      'grant select on table %I.%I to authenticated',
      table_record.schema_name,
      table_record.table_name
    );
    execute format(
      'drop policy if exists ims_super_admin_select_all on %I.%I',
      table_record.schema_name,
      table_record.table_name
    );
    execute format(
      'create policy ims_super_admin_select_all on %I.%I for select to authenticated using ((select ims_private.is_master_or_super_admin()))',
      table_record.schema_name,
      table_record.table_name
    );
  end loop;
end
$migration$;

commit;
