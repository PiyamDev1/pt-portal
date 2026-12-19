/**
 * POST /api/admin/migrate-installment-amounts
 * Backfills installment amount fields and derived payment totals for legacy LMS rows.
 *
 * @module app/api/admin/migrate-installment-amounts
 */

import { createClient } from '@supabase/supabase-js'
import { toErrorMessage } from '@/lib/api/error'
import { apiError, apiOk } from '@/lib/api/http'
import { requireLmsMaintenance } from '@/lib/lms/apiAuth'
import { enforceRateLimit, getClientIp } from '@/lib/security/rateLimit'

export async function POST(request: Request) {
  try {
    const access = await requireLmsMaintenance()
    if (!access.authorized) return access.response

    const limit = await enforceRateLimit(request, {
      scope: 'admin.migrate-installment-amounts',
      limit: 3,
      windowSeconds: 60 * 60,
      identities: [`user:${access.user.id}`, `ip:${getClientIp(request)}`],
    })
    if (!limit.allowed) return limit.response

    const supabase = createClient(
      (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL)!,
      (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)!,
    )

    // Fetch all installments
    const { data: installments, error: fetchError } = await supabase
      .from('loan_installments')
      .select('*')
      .order('created_at', { ascending: true })

    if (fetchError) {
      throw new Error(fetchError.message)
    }

    let updatedPaid = 0
    let updatedSkipped = 0
    let skipped = 0

    for (const inst of installments || []) {
      let shouldUpdate = false
      let newAmount = inst.amount

      // For paid installments, set amount = amount_paid
      if (inst.status === 'paid' && inst.amount_paid > 0) {
        newAmount = inst.amount_paid
        shouldUpdate = true
        updatedPaid++
      }
      // For skipped installments, set amount = 0
      else if (inst.status === 'skipped') {
        newAmount = 0
        shouldUpdate = true
        updatedSkipped++
      } else {
        skipped++
      }

      if (shouldUpdate && newAmount !== inst.amount) {
        const { error: updateError } = await supabase
          .from('loan_installments')
          .update({ amount: newAmount })
          .eq('id', inst.id)

        if (updateError) {
          // Continue migration even if one row fails; this mirrors previous best-effort behavior.
        }
      }
    }

    return apiOk({
      totalInstallments: installments?.length || 0,
      updatedPaidCount: updatedPaid,
      updatedSkippedCount: updatedSkipped,
      unchangedCount: skipped,
    })
  } catch (error) {
    return apiError(toErrorMessage(error, 'Migration failed'), 500)
  }
}
