begin;

select pg_advisory_xact_lock(hashtextextended('ticketing:schema-migration', 0));

do $followup_schema_guard$
declare
  installed_version bigint;
begin
  select version into installed_version
  from public.portal_schema_versions
  where component = 'ticketing'
  for update;

  if installed_version is null or installed_version < 2026082703 then
    raise exception 'Ticketing capability 2026082703 is required before IMS follow-up capability 2026121901'
      using errcode = '55000', hint = 'TICKETING_SCHEMA_NOT_READY';
  end if;
end
$followup_schema_guard$;

alter table public.pakistani_passport_applications
  add column if not exists payment_status text not null default 'unknown',
  add column if not exists payment_amount numeric(12, 2),
  add column if not exists payment_note text,
  add column if not exists payment_refunded_at timestamptz;

do $passport_payment_constraints$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.pakistani_passport_applications'::regclass
      and conname = 'pakistani_passport_applications_payment_status_check'
  ) then
    alter table public.pakistani_passport_applications
      add constraint pakistani_passport_applications_payment_status_check
      check (payment_status in ('unknown', 'not_taken', 'taken', 'refunded'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.pakistani_passport_applications'::regclass
      and conname = 'pakistani_passport_applications_payment_amount_check'
  ) then
    alter table public.pakistani_passport_applications
      add constraint pakistani_passport_applications_payment_amount_check
      check (payment_amount is null or payment_amount >= 0);
  end if;
end
$passport_payment_constraints$;

alter table public.pakistani_passport_status_history
  add column if not exists details text;

-- The latest active holiday package created for Qaseem Aziz was already shared
-- with him, but its customer portal token was never enabled by the voucher flow.
with qaseem_holiday_package as (
  select id
  from public.travel_packages
  where lower(regexp_replace(btrim(customer_name), '\s+', ' ', 'g')) = 'qaseem aziz'
    and lower(btrim(package_type)) = 'holiday'
    and archived_at is null
  order by created_at desc
  limit 1
)
update public.travel_packages package
set document_access_enabled = true,
    document_access_token = coalesce(
      package.document_access_token,
      substr(replace(gen_random_uuid()::text, '-', ''), 1, 28)
    ),
    document_access_expires_at = case
      when package.document_access_expires_at > now() then package.document_access_expires_at
      else now() + interval '10 months'
    end,
    document_release_status = 'released',
    customer_access_last_name = coalesce(nullif(btrim(package.customer_access_last_name), ''), 'Aziz'),
    portal_access_created_at = coalesce(package.portal_access_created_at, now())
from qaseem_holiday_package target
where package.id = target.id;

create or replace function public.ticketing_append_service_transaction_assisted(
  p_actor_employee_id uuid,
  p_booking_id uuid,
  p_idempotency_key text,
  p_entry jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
set row_security = off
as $$
declare
  responsible_employee_id uuid;
  current_attribution_id uuid;
  current_attributed_employee_id uuid;
  actor_is_authorized boolean := false;
  result_value jsonb;
  child_transaction_id uuid;
begin
  if p_actor_employee_id is null then
    raise exception 'Authenticated Ticketing employee required' using errcode = '42501';
  end if;

  select booking.owner_employee_id
  into responsible_employee_id
  from public.ticket_bookings booking
  where booking.id = p_booking_id
    and booking.archived_at is null
  for share;

  if responsible_employee_id is null then
    raise exception 'Ticket record not found'
      using errcode = 'P0002', hint = 'TICKETING_RECORD_NOT_FOUND';
  end if;

  select attribution.id, attribution.primary_employee_id
  into current_attribution_id, current_attributed_employee_id
  from public.ticket_booking_attribution_versions attribution
  where attribution.booking_id = p_booking_id
  order by attribution.attribution_version desc, attribution.created_at desc
  limit 1
  for share;

  if current_attribution_id is null
    or current_attributed_employee_id is distinct from responsible_employee_id then
    raise exception 'Ticket attribution requires an audited correction'
      using errcode = '55000', hint = 'TICKETING_CORRECTION_REQUIRED';
  end if;

  if p_actor_employee_id <> responsible_employee_id then
    select exists (
      select 1
      from public.employees employee
      join public.roles role on role.id = employee.role_id
      where employee.id = p_actor_employee_id
        and employee.is_active
        and (
          regexp_replace(lower(btrim(role.name)), '[_-]+', ' ', 'g')
            in ('manager', 'maintenance admin', 'admin', 'master admin', 'super admin')
          or exists (
            select 1
            from public.employee_departments membership
            join public.departments department on department.id = membership.department_id
            where membership.employee_id = employee.id
              and lower(btrim(department.name)) = 'ticketing'
          )
        )
    ) into actor_is_authorized;

    if not actor_is_authorized or not exists (
      select 1
      from public.ticket_booking_attribution_assistants assistant
      where assistant.attribution_id = current_attribution_id
        and assistant.booking_id = p_booking_id
        and assistant.employee_id = p_actor_employee_id
    ) then
      raise exception 'Only an active assistant assigned to this ticket may enter DC/R-ER on behalf of the responsible agent'
        using errcode = '42501';
    end if;
  end if;

  result_value := public.ticketing_append_service_transaction_allocated(
    responsible_employee_id,
    p_booking_id,
    p_idempotency_key,
    p_entry
  );

  child_transaction_id := nullif(result_value -> 'transaction' ->> 'id', '')::uuid;
  if child_transaction_id is null then
    raise exception 'Ticketing returned an invalid service transaction result'
      using errcode = '55000', hint = 'TICKETING_CORRECTION_REQUIRED';
  end if;

  if p_actor_employee_id <> responsible_employee_id
    and coalesce((result_value ->> 'idempotentReplay')::boolean, false) = false then
    insert into public.ticket_audit_events (
      entity_type,
      entity_id,
      booking_id,
      transaction_id,
      action,
      actor_employee_id,
      reason,
      before_state,
      after_state
    ) values (
      'transaction',
      child_transaction_id,
      p_booking_id,
      child_transaction_id,
      'append_service_transaction_assisted',
      p_actor_employee_id,
      'Assigned assistant entered DC/R-ER on behalf of the responsible employee.',
      jsonb_build_object('responsible_employee_id', responsible_employee_id),
      jsonb_build_object(
        'responsible_employee_id', responsible_employee_id,
        'assistant_employee_id', p_actor_employee_id,
        'service_type', p_entry ->> 'serviceType'
      )
    );
  end if;

  return result_value || jsonb_build_object(
    'assistedBy', p_actor_employee_id,
    'responsibleEmployeeId', responsible_employee_id
  );
end
$$;

comment on function public.ticketing_append_service_transaction_assisted(uuid, uuid, text, jsonb)
is 'Allows an active assistant on the current booking attribution to enter allocated DC/R-ER for the responsible employee, recording the real assistant in the immutable audit log.';

revoke all on function public.ticketing_append_service_transaction_assisted(uuid, uuid, text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.ticketing_append_service_transaction_assisted(uuid, uuid, text, jsonb)
  to service_role;

insert into public.portal_schema_versions (component, version, applied_at, details)
values (
  'ticketing',
  2026121901,
  now(),
  coalesce((select details from public.portal_schema_versions where component = 'ticketing'), '{}'::jsonb)
    || jsonb_build_object(
      'capabilities', coalesce((
        select details -> 'capabilities'
        from public.portal_schema_versions
        where component = 'ticketing'
          and jsonb_typeof(details -> 'capabilities') = 'array'
      ), '[]'::jsonb) || jsonb_build_array('assisted-dc-rer-on-behalf')
    )
)
on conflict (component) do update
set version = greatest(public.portal_schema_versions.version, excluded.version),
    applied_at = excluded.applied_at,
    details = excluded.details;

commit;
