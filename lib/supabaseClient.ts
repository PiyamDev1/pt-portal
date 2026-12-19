/**
 * Shared Supabase Client Singleton
 * Reuses connection across all requests for better performance
 *
 * @module lib/supabaseClient
 */

import { createClient } from '@supabase/supabase-js'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database, LegacyDatabase } from '@/types/supabase'

let supabaseClient: SupabaseClient<LegacyDatabase> | null = null

/**
 * Get or create the Supabase client singleton
 * Uses service role key for server-side operations (full access)
 */
export function getSupabaseClient() {
  if (!supabaseClient) {
    const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL
    const serviceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY

    if (!supabaseUrl || !serviceKey) {
      throw new Error('Supabase server client is not configured.')
    }

    supabaseClient = createClient<LegacyDatabase>(
      supabaseUrl,
      serviceKey,
    )
  }
  return supabaseClient
}

/**
 * Exact generated-schema view of the shared client.
 *
 * Existing callers use `getSupabaseClient` while their payloads are migrated.
 * New server code should prefer this accessor so table rows and mutations are
 * checked against the linked Supabase schema.
 */
export function getStrictSupabaseClient(): SupabaseClient<Database> {
  return getSupabaseClient() as unknown as SupabaseClient<Database>
}

/**
 * Get Supabase client with anon key (client-side auth)
 * Used in server components that need to respect RLS
 */
export function getSupabaseAnonClient() {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)

  if (!supabaseUrl || !supabaseKey) {
    throw new Error('Supabase client is not configured.')
  }

  return createClient<Database>(
    supabaseUrl,
    supabaseKey,
  )
}
