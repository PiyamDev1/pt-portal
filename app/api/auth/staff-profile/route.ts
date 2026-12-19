import { NextResponse } from 'next/server'
import { getRouteSupabaseClient } from '@/lib/api/serverSupabase'
import { getServiceSupabaseClient } from '@/lib/api/serviceSupabase'

type LocationSummary = { branch_code?: string | null }

type LoginEmployee = {
  is_active: boolean | null
  is_temporary_password: boolean | null
  locations: LocationSummary | LocationSummary[] | null
}

/** Return only the signed-in user's login checks, independent of table RLS. */
export async function GET() {
  const authClient = await getRouteSupabaseClient()
  const {
    data: { user },
    error: authError,
  } = await authClient.auth.getUser()

  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { data, error } = await getServiceSupabaseClient()
    .from('employees')
    .select('is_active, is_temporary_password, locations(branch_code)')
    .eq('id', user.id)
    .maybeSingle<LoginEmployee>()

  if (error || !data) {
    return NextResponse.json(
      { error: 'Staff account could not be verified' },
      { status: error ? 503 : 403, headers: { 'Cache-Control': 'private, no-store' } },
    )
  }

  return NextResponse.json(
    { employee: data },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}
