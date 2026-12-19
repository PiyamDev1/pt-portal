begin;

-- The Applications Hub is available to all active IMS employees. Keep its
-- database read boundary aligned with the module catalogue while leaving
-- employee, finance, ticketing, and other module policies untouched.
create or replace function ims_private.is_active_ims_employee()
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select exists (
    select 1
    from public.employees employee
    where employee.id = (select auth.uid())
      and employee.is_active = true
  );
$$;

grant usage on schema ims_private to authenticated;
revoke all on function ims_private.is_active_ims_employee() from public, anon;
grant execute on function ims_private.is_active_ims_employee() to authenticated;

grant select on table
  public.applicants,
  public.applications,
  public.nadra_services,
  public.nadra_status_history,
  public.nicop_cnic_details,
  public.poc_details,
  public.british_passport_applications,
  public.visa_applications,
  public.visa_countries,
  public.visa_types,
  public.pakistani_passport_applications,
  public.pakistani_passport_drafts,
  public.pakistani_passport_status_history
to authenticated;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'applicants',
    'applications',
    'nadra_services',
    'nadra_status_history',
    'nicop_cnic_details',
    'poc_details',
    'british_passport_applications',
    'visa_applications',
    'visa_countries',
    'visa_types',
    'pakistani_passport_status_history'
  ] loop
    execute format(
      'drop policy if exists ims_active_staff_application_read on public.%I',
      table_name
    );
    execute format(
      'create policy ims_active_staff_application_read on public.%I for select to authenticated using ((select ims_private.is_active_ims_employee()))',
      table_name
    );
  end loop;
end;
$$;

-- The old authenticated read predicates also admitted customer accounts.
-- These records are now readable by active IMS staff while their super-admin
-- policy remains in place as an explicit administrative path.
alter policy "Allow read access for authenticated users"
  on public.pakistani_passport_applications
  using ((select ims_private.is_active_ims_employee()));

alter policy "Allow insert access for authenticated users"
  on public.pakistani_passport_applications
  with check ((select ims_private.is_active_ims_employee()));

alter policy "Allow update access for authenticated users"
  on public.pakistani_passport_applications
  using ((select ims_private.is_active_ims_employee()))
  with check ((select ims_private.is_active_ims_employee()));

alter policy "Authenticated can read Pakistani passport drafts"
  on public.pakistani_passport_drafts
  using ((select ims_private.is_active_ims_employee()));

alter policy "Authenticated can insert Pakistani passport drafts"
  on public.pakistani_passport_drafts
  with check ((select ims_private.is_active_ims_employee()));

alter policy "Authenticated can update Pakistani passport drafts"
  on public.pakistani_passport_drafts
  using ((select ims_private.is_active_ims_employee()))
  with check ((select ims_private.is_active_ims_employee()));

alter table public.pakistani_passport_status_history
  add column if not exists entry_type text not null default 'status';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.pakistani_passport_status_history'::regclass
      and conname = 'pakistani_passport_status_history_entry_type_check'
  ) then
    alter table public.pakistani_passport_status_history
      add constraint pakistani_passport_status_history_entry_type_check
      check (entry_type in ('status', 'remark'));
  end if;
end;
$$;

-- Resolve common Applications joins and timeline ordering without table scans.
create index if not exists applications_applicant_id_idx
  on public.applications (applicant_id);
create index if not exists applications_family_head_id_idx
  on public.applications (family_head_id);
create index if not exists applications_submitted_by_employee_id_idx
  on public.applications (submitted_by_employee_id);
create index if not exists applications_created_at_desc_idx
  on public.applications (created_at desc);
create index if not exists applicants_referred_by_applicant_id_idx
  on public.applicants (referred_by_applicant_id);
create index if not exists nadra_status_history_service_changed_at_idx
  on public.nadra_status_history (nadra_service_id, changed_at desc);
create index if not exists pakistani_passport_status_history_passport_changed_at_idx
  on public.pakistani_passport_status_history (passport_application_id, changed_at desc);
create index if not exists british_passport_applications_created_at_desc_idx
  on public.british_passport_applications (created_at desc);
create index if not exists visa_applications_created_at_desc_idx
  on public.visa_applications (created_at desc);

-- PostgreSQL can cache auth helper values per statement when they are wrapped
-- in scalar subqueries, instead of re-running them for every candidate row.
do $$
declare
  policy_row record;
  policy_qual text;
  policy_check text;
  alter_sql text;
begin
  for policy_row in
    select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (
        coalesce(qual, '') ~* 'auth\.(uid|jwt|role)\s*\('
        or coalesce(with_check, '') ~* 'auth\.(uid|jwt|role)\s*\('
        or coalesce(qual, '') like '%accounting_can_manage_ledger_v1()%'
        or coalesce(with_check, '') like '%accounting_can_manage_ledger_v1()%'
      )
  loop
    policy_qual := policy_row.qual;
    policy_check := policy_row.with_check;

    if policy_qual is not null then
      policy_qual := regexp_replace(
        policy_qual,
        '\(\s*SELECT\s+auth\.(uid|jwt|role)\(\)(\s+AS\s+[[:alnum:]_]+)?\s*\)',
        'auth.\1()',
        'gi'
      );
      policy_qual := regexp_replace(policy_qual, 'auth\.uid\(\)', '(SELECT auth.uid())', 'gi');
      policy_qual := regexp_replace(policy_qual, 'auth\.jwt\(\)', '(SELECT auth.jwt())', 'gi');
      policy_qual := regexp_replace(policy_qual, 'auth\.role\(\)', '(SELECT auth.role())', 'gi');
      policy_qual := replace(
        policy_qual,
        'accounting_can_manage_ledger_v1()',
        '(SELECT public.accounting_can_manage_ledger_v1())'
      );
    end if;

    if policy_check is not null then
      policy_check := regexp_replace(
        policy_check,
        '\(\s*SELECT\s+auth\.(uid|jwt|role)\(\)(\s+AS\s+[[:alnum:]_]+)?\s*\)',
        'auth.\1()',
        'gi'
      );
      policy_check := regexp_replace(policy_check, 'auth\.uid\(\)', '(SELECT auth.uid())', 'gi');
      policy_check := regexp_replace(policy_check, 'auth\.jwt\(\)', '(SELECT auth.jwt())', 'gi');
      policy_check := regexp_replace(policy_check, 'auth\.role\(\)', '(SELECT auth.role())', 'gi');
      policy_check := replace(
        policy_check,
        'accounting_can_manage_ledger_v1()',
        '(SELECT public.accounting_can_manage_ledger_v1())'
      );
    end if;

    alter_sql := format('alter policy %I on %I.%I', policy_row.policyname, policy_row.schemaname, policy_row.tablename);
    if policy_qual is not null then
      alter_sql := alter_sql || format(' using (%s)', policy_qual);
    end if;
    if policy_check is not null then
      alter_sql := alter_sql || format(' with check (%s)', policy_check);
    end if;
    execute alter_sql;
  end loop;
end;
$$;

commit;
