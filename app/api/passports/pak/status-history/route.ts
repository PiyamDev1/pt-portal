/**
 * GET /api/passports/pak/status-history
 * Returns status transition history for Pakistani passport applications.
 *
 * @module app/api/passports/pak/status-history
 */
import { z } from 'zod'
import { apiOk, apiError } from '@/lib/api/http'
import { toErrorMessage } from '@/lib/api/error'
import { parseBodyWithSchema } from '@/lib/api/request'
import { getServiceSupabaseClient } from '@/lib/api/serviceSupabase'
import { requireStaffSession } from '@/lib/auth/staffSession'

const pakPassportHistoryQuerySchema = z.object({
  applicationId: z.string().trim().max(200).optional(),
  passportId: z.string().trim().max(200).optional(),
})

const pakPassportHistoryRemarkSchema = z
  .object({
    applicationId: z.string().trim().max(200).optional(),
    passportId: z.string().trim().max(200).optional(),
    details: z.string().trim().min(1, 'A tracking note is required').max(2000),
  })
  .refine((value) => Boolean(value.applicationId || value.passportId), {
    message: 'An application or passport ID is required',
  })

async function resolvePassportId(
  supabase: ReturnType<typeof getServiceSupabaseClient>,
  applicationId?: string,
  passportId?: string,
) {
  if (passportId) return passportId
  if (!applicationId) return null

  const { data: link, error: linkError } = await supabase
    .from('pakistani_passport_applications')
    .select('id')
    .eq('application_id', applicationId)
    .maybeSingle()

  if (linkError) throw linkError
  if (link) return link.id

  const { data: direct, error: directError } = await supabase
    .from('pakistani_passport_applications')
    .select('id')
    .eq('id', applicationId)
    .maybeSingle()
  if (directError) throw directError
  return direct?.id || null
}

export async function GET(request: Request) {
  const access = await requireStaffSession()
  if (!access.authorized) return access.response

  try {
    const { searchParams } = new URL(request.url)
    const parsedQuery = pakPassportHistoryQuerySchema.safeParse({
      applicationId: searchParams.get('applicationId') ?? undefined,
      passportId: searchParams.get('passportId') ?? undefined,
    })
    if (!parsedQuery.success) {
      return apiError(parsedQuery.error.issues[0]?.message || 'Invalid query parameters', 400)
    }

    const { applicationId } = parsedQuery.data
    let targetPassportId = parsedQuery.data.passportId
    const supabase = getServiceSupabaseClient()

    if (!targetPassportId && applicationId) {
      targetPassportId = await resolvePassportId(supabase, applicationId)
    }

    if (!targetPassportId) return apiError('Record not found', 404)

    const { data: history, error } = await supabase
      .from('pakistani_passport_status_history')
      .select(
        `
        id,
        entry_type,
        new_status,
        details,
        changed_at,
        employees ( full_name )
      `,
      )
      .eq('passport_application_id', targetPassportId)
      .order('changed_at', { ascending: false })

    if (error) throw error

    const formattedHistory = (history || []).map((item) => {
      const employee = Array.isArray(item.employees) ? item.employees[0] : item.employees
      return {
        id: item.id,
        entryType: item.entry_type || 'status',
        status: item.new_status,
        changed_by: employee?.full_name || 'System',
        date: item.changed_at,
        description: item.details || `Status changed to ${item.new_status}`,
      }
    })

    return apiOk({ history: formattedHistory })
  } catch (error) {
    return apiError(toErrorMessage(error, 'Failed to load PK passport status history'), 500)
  }
}

export async function POST(request: Request) {
  const access = await requireStaffSession()
  if (!access.authorized) return access.response

  try {
    const { data: body, error: bodyError } = await parseBodyWithSchema(
      request,
      pakPassportHistoryRemarkSchema,
      { maxBytes: 12 * 1024 },
    )
    if (bodyError || !body) return apiError(bodyError || 'Invalid tracking note', 400)

    const supabase = getServiceSupabaseClient()
    const passportId = await resolvePassportId(supabase, body.applicationId, body.passportId)
    if (!passportId) return apiError('Passport application not found', 404)

    const { data: passport, error: passportError } = await supabase
      .from('pakistani_passport_applications')
      .select('status')
      .eq('id', passportId)
      .maybeSingle()
    if (passportError) throw passportError
    if (!passport) return apiError('Passport application not found', 404)

    const { error } = await supabase.from('pakistani_passport_status_history').insert({
      passport_application_id: passportId,
      new_status: passport.status,
      changed_by: access.user.id,
      entry_type: 'remark',
      details: body.details,
    })
    if (error) throw error

    return apiOk({ saved: true })
  } catch (error) {
    return apiError(toErrorMessage(error, 'Failed to add passport tracking note'), 500)
  }
}
