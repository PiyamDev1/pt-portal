/**
 * API Route: Timeclock Events
 *
 * GET  /api/timeclock/events
 *   Returns timeclock punch events visible to the current user.
 *   Access is role-scoped:
 *     - Maintenance / org-admin: full access to all employees
 *     - Manager: own punches + all direct reports (recursive)
 *     - Employee: own punches only
 *   Query params:
 *     employeeId  string  - Filter events for a specific employee
 *     date        string  - Filter by YYYY-MM-DD date (UTC day bounds)
 *     startDate   string  - Range start (inclusive)
 *     endDate     string  - Range end (inclusive)
 *     limit       number  - Max rows (default 100)
 *     offset      number  - Pagination offset
 *
 * PATCH /api/timeclock/events
 *   Creates a manual punch event for an employee.
 *   Body: { employeeId, punchType, timestamp, deviceId? }
 *
 * Authentication: Session cookie (role-based access control enforced)
 * Response Errors: 401 Unauthorized | 403 Forbidden | 500 DB error
 */
import { createServerClient } from '@supabase/auth-helpers-nextjs'
import { cookies } from 'next/headers'
import { createClient } from '@supabase/supabase-js'
import { apiOk, apiError } from '@/lib/api/http'
import { toErrorMessage } from '@/lib/api/error'
import {
  hasMaintenanceTimeclockAccess,
  hasManagerTimeclockAccess,
  normalizeRoleName,
  pickRoleName,
} from '@/lib/timeclockAccess'

export const dynamic = 'force-dynamic'

type EmployeeRow = {
  id: string
  full_name: string
  manager_id: string | null
  roles?: { name?: string } | { name?: string }[] | null
}

const supabaseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL)!
const serviceKey = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)!

const collectReports = (managerId: string, employees: EmployeeRow[]) => {
  const reports: string[] = []
  const stack = [managerId]

  while (stack.length > 0) {
    const current = stack.pop()
    if (!current) continue
    employees.forEach((emp) => {
      if (emp.manager_id === current) {
        reports.push(emp.id)
        stack.push(emp.id)
      }
    })
  }

  return reports
}

const getRoleName = (employee?: EmployeeRow | null) => {
  if (!employee?.roles) return null
  return Array.isArray(employee.roles) ? employee.roles[0]?.name : employee.roles?.name
}

export async function GET(request: Request) {
  try {
    if (!supabaseUrl || !serviceKey) {
      return apiError('Supabase not configured', 500)
    }

    const adminSupabase = createClient(supabaseUrl, serviceKey)

    const cookieStore = await cookies()
    const supabase = createServerClient(
      supabaseUrl,
      (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll()
          },
          setAll() {},
        },
      },
    )

    const {
      data: { user: authUser },
      error: authError,
    } = await supabase.auth.getUser()
    if (authError || !authUser) {
      return apiError('Unauthorized', 401)
    }

    const { searchParams } = new URL(request.url)
    const scope = (searchParams.get('scope') || 'self').toLowerCase()
    const employeeId = searchParams.get('employeeId') || null
    const pageSizeParam = parseInt(searchParams.get('pageSize') || '25', 10)
    const exportMode = searchParams.get('export') === '1'
    const maxPageSize = exportMode ? 5000 : 200
    const limit = Math.min(Math.max(pageSizeParam, 1), maxPageSize)
    const page = Math.max(parseInt(searchParams.get('page') || '1', 10), 1)
    const offset = (page - 1) * limit
    const from = searchParams.get('from')
    const to = searchParams.get('to')

    const { data: employees, error: employeesError } = await adminSupabase
      .from('employees')
      .select('id, full_name, manager_id, roles ( name )')

    if (employeesError) throw employeesError

    const employeeRows = (employees || []) as EmployeeRow[]
    const currentUser = employeeRows.find((emp) => emp.id === authUser.id) || null
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', authUser.id)
      .maybeSingle()

    const roleName = pickRoleName(getRoleName(currentUser), profile?.role)
    const isMasterAdmin = normalizeRoleName(roleName) === 'master admin'
    const subtreeIds = collectReports(authUser.id, employeeRows)
    const hasManagerAccess = hasManagerTimeclockAccess(roleName, subtreeIds.length)
    const hasMaintenanceAccess = hasMaintenanceTimeclockAccess(roleName)
    const canAdjustTime = isMasterAdmin || hasMaintenanceAccess

    if (scope === 'self') {
      let query = adminSupabase
        .from('timeclock_events')
        .select(
          `
          id,
          employee_id,
          event_type,
          punch_type,
          device_ts,
          scanned_at,
          adjusted_device_ts,
          adjusted_scanned_at,
          adjusted_at,
          adjustment_reason,
          geo,
          device_id,
          timeclock_devices ( name )
        `,
          { count: 'exact' },
        )
        .eq('employee_id', authUser.id)

      if (from) {
        query = query.gte('scanned_at', from)
      }

      if (to) {
        query = query.lte('scanned_at', to)
      }

      const {
        data: events,
        error,
        count,
      } = await query.order('scanned_at', { ascending: false }).range(offset, offset + limit - 1)

      if (error) throw error

      return apiOk({
        events: events || [],
        total: count || 0,
        page,
        pageSize: limit,
        role: roleName || null,
        canAdjustTime,
      })
    }

    if (scope === 'team') {
      const allowedIds = new Set(
        hasMaintenanceAccess || isMasterAdmin
          ? employeeRows.map((emp) => emp.id)
          : [authUser.id, ...subtreeIds],
      )

      if (!hasMaintenanceAccess && !isMasterAdmin && !hasManagerAccess) {
        return apiError('Forbidden', 403)
      }

      if (employeeId && !allowedIds.has(employeeId)) {
        return apiError('Forbidden', 403)
      }

      const idsToQuery = employeeId ? [employeeId] : Array.from(allowedIds)

      let query = adminSupabase
        .from('timeclock_events')
        .select(
          `
          id,
          employee_id,
          event_type,
          punch_type,
          device_ts,
          scanned_at,
          adjusted_device_ts,
          adjusted_scanned_at,
          adjusted_at,
          adjustment_reason,
          geo,
          device_id,
          employees ( full_name ),
          timeclock_devices ( name )
        `,
          { count: 'exact' },
        )
        .in('employee_id', idsToQuery)

      if (from) {
        query = query.gte('scanned_at', from)
      }

      if (to) {
        query = query.lte('scanned_at', to)
      }

      const {
        data: events,
        error,
        count,
      } = await query.order('scanned_at', { ascending: false }).range(offset, offset + limit - 1)

      if (error) throw error

      const employeeOptions = Array.from(allowedIds)
        .map((id) => {
          const match = employeeRows.find((emp) => emp.id === id)
          return match ? { id: match.id, name: match.full_name } : null
        })
        .filter(Boolean)
        .sort((a: any, b: any) => a.name.localeCompare(b.name))

      return apiOk({
        events: events || [],
        total: count || 0,
        page,
        pageSize: limit,
        employees: employeeOptions,
        role: roleName || null,
        canAdjustTime,
      })
    }

    return apiError('Invalid scope', 400)
  } catch (error: any) {
    console.error('[TIMECLOCK EVENTS] Error:', error)
    return apiError(toErrorMessage(error, 'Server error'), 500)
  }
}
