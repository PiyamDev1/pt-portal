begin;

-- The active-staff Applications policy already includes every active Master
-- and Super Admin, so the parallel all-admin SELECT policy is redundant on
-- these module tables. Keep one authenticated SELECT policy per table.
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
    'pakistani_passport_applications',
    'pakistani_passport_drafts',
    'pakistani_passport_status_history'
  ] loop
    execute format(
      'drop policy if exists ims_super_admin_select_all on public.%I',
      table_name
    );
  end loop;
end;
$$;

commit;
