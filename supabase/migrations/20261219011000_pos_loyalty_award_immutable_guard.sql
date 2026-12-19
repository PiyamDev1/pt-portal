begin;

create or replace function public.pos_reject_immutable_mutation_v1()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
    and tg_table_schema = 'public'
    and tg_table_name = 'pos_transactions'
    and old.loyalty_mobile_user_id is null
    and old.loyalty_source_reference is null
    and old.loyalty_points_awarded = 0
    and new.loyalty_mobile_user_id is not null
    and new.loyalty_points_awarded > 0
    and new.loyalty_source_reference = public.customer_loyalty_source_reference_v1(
      'service', 'pos', old.id
    )
    and (to_jsonb(new) - array[
      'loyalty_mobile_user_id', 'loyalty_source_reference', 'loyalty_points_awarded'
    ]) = (to_jsonb(old) - array[
      'loyalty_mobile_user_id', 'loyalty_source_reference', 'loyalty_points_awarded'
    ])
    and exists (
      select 1
      from public.customer_loyalty_awards award
      where award.mobile_user_id = new.loyalty_mobile_user_id
        and award.source_reference = new.loyalty_source_reference
        and award.points = new.loyalty_points_awarded
        and award.state in ('pending', 'available')
    )
  then
    return new;
  end if;

  raise exception 'Posted POS history is immutable'
    using errcode = '55000', hint = 'POS_IMMUTABLE_HISTORY';
end;
$$;

insert into public.portal_schema_versions(component, version, applied_at, details)
values (
  'pos',
  2026121901,
  clock_timestamp(),
  jsonb_build_object('migration', '20261219011000_pos_loyalty_award_immutable_guard.sql')
)
on conflict(component) do update set
  version = excluded.version,
  applied_at = excluded.applied_at,
  details = coalesce(public.portal_schema_versions.details, '{}'::jsonb) || excluded.details
where public.portal_schema_versions.version < excluded.version;

commit;
