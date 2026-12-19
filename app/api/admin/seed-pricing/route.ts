/**
 * POST /api/admin/seed-pricing
 * Seeds default pricing catalog entries across supported service modules.
 *
 * @module app/api/admin/seed-pricing
 */

import { NextRequest } from 'next/server'
import { toErrorMessage } from '@/lib/api/error'
import { apiError, apiOk } from '@/lib/api/http'
import { getServiceSupabaseClient } from '@/lib/api/serviceSupabase'
import { requireMaintenanceSession } from '@/lib/adminSessionAuth'
import { enforceRateLimit, getClientIp } from '@/lib/security/rateLimit'

export async function POST(request: NextRequest) {
  const access = await requireMaintenanceSession()
  if (!access.authorized) return access.response

  const limit = await enforceRateLimit(request, {
    scope: 'admin.seed-pricing',
    limit: 3,
    windowSeconds: 60 * 60,
    identities: [`user:${access.user.id}`, `ip:${getClientIp(request)}`],
  })
  if (!limit.allowed) return limit.response

  try {
    if (
      !(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL) ||
      !(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)
    ) {
      return apiError('Supabase not configured', 500)
    }

    const supabase = getServiceSupabaseClient()

    // Insert NADRA pricing
    const nadraPricing = [
      { service_type: 'NICOP/CNIC', service_option: 'Normal', cost_price: 0, sale_price: 0 },
      { service_type: 'NICOP/CNIC', service_option: 'Executive', cost_price: 0, sale_price: 0 },
      {
        service_type: 'NICOP/CNIC',
        service_option: 'Upgrade to Fast',
        cost_price: 0,
        sale_price: 0,
      },
      { service_type: 'NICOP/CNIC', service_option: 'Modification', cost_price: 0, sale_price: 0 },
      { service_type: 'NICOP/CNIC', service_option: 'Reprint', cost_price: 0, sale_price: 0 },
      { service_type: 'NICOP/CNIC', service_option: 'Cancellation', cost_price: 0, sale_price: 0 },
      { service_type: 'POC', service_option: 'Normal', cost_price: 0, sale_price: 0 },
      { service_type: 'POC', service_option: 'Executive', cost_price: 0, sale_price: 0 },
      { service_type: 'POC', service_option: 'Upgrade to Fast', cost_price: 0, sale_price: 0 },
      { service_type: 'POC', service_option: 'Modification', cost_price: 0, sale_price: 0 },
      { service_type: 'POC', service_option: 'Reprint', cost_price: 0, sale_price: 0 },
      { service_type: 'POC', service_option: 'Cancellation', cost_price: 0, sale_price: 0 },
      { service_type: 'FRC', service_option: 'Normal', cost_price: 0, sale_price: 0 },
      { service_type: 'FRC', service_option: 'Executive', cost_price: 0, sale_price: 0 },
      { service_type: 'FRC', service_option: 'Upgrade to Fast', cost_price: 0, sale_price: 0 },
      { service_type: 'FRC', service_option: 'Modification', cost_price: 0, sale_price: 0 },
      { service_type: 'FRC', service_option: 'Reprint', cost_price: 0, sale_price: 0 },
      { service_type: 'FRC', service_option: 'Cancellation', cost_price: 0, sale_price: 0 },
      { service_type: 'CRC', service_option: 'Normal', cost_price: 0, sale_price: 0 },
      { service_type: 'CRC', service_option: 'Executive', cost_price: 0, sale_price: 0 },
      { service_type: 'CRC', service_option: 'Upgrade to Fast', cost_price: 0, sale_price: 0 },
      { service_type: 'CRC', service_option: 'Modification', cost_price: 0, sale_price: 0 },
      { service_type: 'CRC', service_option: 'Reprint', cost_price: 0, sale_price: 0 },
      { service_type: 'CRC', service_option: 'Cancellation', cost_price: 0, sale_price: 0 },
      { service_type: 'POA', service_option: 'Normal', cost_price: 0, sale_price: 0 },
      { service_type: 'POA', service_option: 'Executive', cost_price: 0, sale_price: 0 },
      { service_type: 'POA', service_option: 'Upgrade to Fast', cost_price: 0, sale_price: 0 },
      { service_type: 'POA', service_option: 'Modification', cost_price: 0, sale_price: 0 },
      { service_type: 'POA', service_option: 'Reprint', cost_price: 0, sale_price: 0 },
      { service_type: 'POA', service_option: 'Cancellation', cost_price: 0, sale_price: 0 },
    ]

    const pkPricing = [
      {
        category: 'Adult 10 Year',
        speed: 'Normal',
        application_type: 'First Time',
        cost_price: 0,
        sale_price: 0,
      },
      {
        category: 'Adult 10 Year',
        speed: 'Normal',
        application_type: 'Renewal',
        cost_price: 0,
        sale_price: 0,
      },
      {
        category: 'Adult 10 Year',
        speed: 'Normal',
        application_type: 'Modification',
        cost_price: 0,
        sale_price: 0,
      },
      {
        category: 'Adult 10 Year',
        speed: 'Normal',
        application_type: 'Lost',
        cost_price: 0,
        sale_price: 0,
      },
      {
        category: 'Adult 10 Year',
        speed: 'Executive',
        application_type: 'First Time',
        cost_price: 0,
        sale_price: 0,
      },
      {
        category: 'Adult 10 Year',
        speed: 'Executive',
        application_type: 'Renewal',
        cost_price: 0,
        sale_price: 0,
      },
      {
        category: 'Adult 10 Year',
        speed: 'Executive',
        application_type: 'Modification',
        cost_price: 0,
        sale_price: 0,
      },
      {
        category: 'Adult 10 Year',
        speed: 'Executive',
        application_type: 'Lost',
        cost_price: 0,
        sale_price: 0,
      },
      {
        category: 'Adult 5 Year',
        speed: 'Normal',
        application_type: 'First Time',
        cost_price: 0,
        sale_price: 0,
      },
      {
        category: 'Adult 5 Year',
        speed: 'Normal',
        application_type: 'Renewal',
        cost_price: 0,
        sale_price: 0,
      },
      {
        category: 'Adult 5 Year',
        speed: 'Normal',
        application_type: 'Modification',
        cost_price: 0,
        sale_price: 0,
      },
      {
        category: 'Adult 5 Year',
        speed: 'Normal',
        application_type: 'Lost',
        cost_price: 0,
        sale_price: 0,
      },
      {
        category: 'Adult 5 Year',
        speed: 'Executive',
        application_type: 'First Time',
        cost_price: 0,
        sale_price: 0,
      },
      {
        category: 'Adult 5 Year',
        speed: 'Executive',
        application_type: 'Renewal',
        cost_price: 0,
        sale_price: 0,
      },
      {
        category: 'Adult 5 Year',
        speed: 'Executive',
        application_type: 'Modification',
        cost_price: 0,
        sale_price: 0,
      },
      {
        category: 'Adult 5 Year',
        speed: 'Executive',
        application_type: 'Lost',
        cost_price: 0,
        sale_price: 0,
      },
      {
        category: 'Child 5 Year',
        speed: 'Normal',
        application_type: 'First Time',
        cost_price: 0,
        sale_price: 0,
      },
      {
        category: 'Child 5 Year',
        speed: 'Normal',
        application_type: 'Renewal',
        cost_price: 0,
        sale_price: 0,
      },
      {
        category: 'Child 5 Year',
        speed: 'Normal',
        application_type: 'Modification',
        cost_price: 0,
        sale_price: 0,
      },
      {
        category: 'Child 5 Year',
        speed: 'Normal',
        application_type: 'Lost',
        cost_price: 0,
        sale_price: 0,
      },
      {
        category: 'Child 5 Year',
        speed: 'Executive',
        application_type: 'First Time',
        cost_price: 0,
        sale_price: 0,
      },
      {
        category: 'Child 5 Year',
        speed: 'Executive',
        application_type: 'Renewal',
        cost_price: 0,
        sale_price: 0,
      },
      {
        category: 'Child 5 Year',
        speed: 'Executive',
        application_type: 'Modification',
        cost_price: 0,
        sale_price: 0,
      },
      {
        category: 'Child 5 Year',
        speed: 'Executive',
        application_type: 'Lost',
        cost_price: 0,
        sale_price: 0,
      },
    ]

    const gbPricing = [
      { age_group: 'Adult', pages: '34', service_type: 'Standard', cost_price: 0, sale_price: 0 },
      { age_group: 'Adult', pages: '34', service_type: 'Express', cost_price: 0, sale_price: 0 },
      { age_group: 'Adult', pages: '34', service_type: 'Premium', cost_price: 0, sale_price: 0 },
      { age_group: 'Adult', pages: '48', service_type: 'Standard', cost_price: 0, sale_price: 0 },
      { age_group: 'Adult', pages: '48', service_type: 'Express', cost_price: 0, sale_price: 0 },
      { age_group: 'Adult', pages: '48', service_type: 'Premium', cost_price: 0, sale_price: 0 },
      { age_group: 'Adult', pages: '52', service_type: 'Standard', cost_price: 0, sale_price: 0 },
      { age_group: 'Adult', pages: '52', service_type: 'Express', cost_price: 0, sale_price: 0 },
      { age_group: 'Adult', pages: '52', service_type: 'Premium', cost_price: 0, sale_price: 0 },
      { age_group: 'Child', pages: '34', service_type: 'Standard', cost_price: 0, sale_price: 0 },
      { age_group: 'Child', pages: '34', service_type: 'Express', cost_price: 0, sale_price: 0 },
      { age_group: 'Child', pages: '34', service_type: 'Premium', cost_price: 0, sale_price: 0 },
      { age_group: 'Child', pages: '48', service_type: 'Standard', cost_price: 0, sale_price: 0 },
      { age_group: 'Child', pages: '48', service_type: 'Express', cost_price: 0, sale_price: 0 },
      { age_group: 'Child', pages: '48', service_type: 'Premium', cost_price: 0, sale_price: 0 },
      { age_group: 'Child', pages: '52', service_type: 'Standard', cost_price: 0, sale_price: 0 },
      { age_group: 'Child', pages: '52', service_type: 'Express', cost_price: 0, sale_price: 0 },
      { age_group: 'Child', pages: '52', service_type: 'Premium', cost_price: 0, sale_price: 0 },
      { age_group: 'Infant', pages: '34', service_type: 'Standard', cost_price: 0, sale_price: 0 },
      { age_group: 'Infant', pages: '34', service_type: 'Express', cost_price: 0, sale_price: 0 },
      { age_group: 'Infant', pages: '34', service_type: 'Premium', cost_price: 0, sale_price: 0 },
      { age_group: 'Infant', pages: '48', service_type: 'Standard', cost_price: 0, sale_price: 0 },
      { age_group: 'Infant', pages: '48', service_type: 'Express', cost_price: 0, sale_price: 0 },
      { age_group: 'Infant', pages: '48', service_type: 'Premium', cost_price: 0, sale_price: 0 },
      { age_group: 'Infant', pages: '52', service_type: 'Standard', cost_price: 0, sale_price: 0 },
      { age_group: 'Infant', pages: '52', service_type: 'Express', cost_price: 0, sale_price: 0 },
      { age_group: 'Infant', pages: '52', service_type: 'Premium', cost_price: 0, sale_price: 0 },
    ]

    // Insert all pricing data
    const [{ error: nadraInsertError }, { error: pkInsertError }, { error: gbInsertError }] =
      await Promise.all([
        supabase.from('nadra_pricing').insert(nadraPricing),
        supabase.from('pk_passport_pricing').insert(pkPricing),
        supabase.from('gb_passport_pricing').insert(gbPricing),
      ])

    if (nadraInsertError) throw new Error(nadraInsertError.message)
    if (pkInsertError) throw new Error(pkInsertError.message)
    if (gbInsertError) throw new Error(gbInsertError.message)

    // Verify counts
    const [nadra, pk, gb] = await Promise.all([
      supabase.from('nadra_pricing').select('count()', { count: 'exact', head: true }),
      supabase.from('pk_passport_pricing').select('count()', { count: 'exact', head: true }),
      supabase.from('gb_passport_pricing').select('count()', { count: 'exact', head: true }),
    ])

    return apiOk({
      nadraCount: nadra.count || 0,
      pkCount: pk.count || 0,
      gbCount: gb.count || 0,
    })
  } catch (error) {
    return apiError(toErrorMessage(error, 'Failed to seed pricing data'), 500)
  }
}
