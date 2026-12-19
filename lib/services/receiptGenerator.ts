/**
 * Module: lib/services/receiptGenerator.ts
 * Receipt generation engine for application service workflows.
 */

import { createClient } from '@supabase/supabase-js'
import QRCode from 'qrcode'
import {
  RECEIPT_COMPANY_NAME,
  RECEIPT_DEFAULT_CURRENCY,
  RECEIPT_PIN_LENGTH,
  RECEIPT_VERIFY_BASE_URL,
} from '@/lib/constants/receiptConfig'
import { generateSecureNumericCode } from '@/lib/security/secureRandom.server'
import { buildReceiptIdempotencyId } from './receiptIdentity'
import { buildReceiptPlainText } from './receiptTemplates'
import { persistGeneratedReceipt } from './receiptStore'

export type ReceiptServiceType = 'nadra' | 'pk_passport' | 'gb_passport' | 'visa'
export type ReceiptType = 'submission' | 'biometrics' | 'refund' | 'collection'

type GenerateReceiptParams = {
  serviceType: ReceiptServiceType
  serviceRecordId: string
  receiptType: ReceiptType
  generatedBy?: string | null
}

type ResolvedSourceData = {
  applicationId: string
  applicantId: string
  applicantName: string
  familyHeadName: string | null
  contactNumber: string | null
  serviceName: string | null
  processingSpeed: string | null
  phone: string | null
  email: string | null
  trackingNumber: string | null
  applicationPin: string | null
  serviceDescription: string | null
  costPrice: number | null
  salePrice: number | null
  currency?: string | null
  payment?: {
    status: 'unknown' | 'not_taken' | 'taken' | 'refunded' | null
    amountTaken: number | null
    amountOver: number | null
    note: string | null
  }
}

export interface GeneratedReceipt {
  id: string
  receiptNumber: string
  applicationId: string
  applicantId: string
  applicantName: string
  familyHeadName: string | null
  contactNumber: string | null
  serviceName: string | null
  processingSpeed: string | null
  phone: string | null
  email: string | null
  serviceType: ReceiptServiceType
  receiptType: ReceiptType
  trackingNumber: string | null
  applicationPin: string | null
  receiptPin: string
  pricing: {
    serviceDescription: string | null
    costPrice: number | null
    salePrice: number | null
    currency: string
  }
  payment?: {
    status: 'unknown' | 'not_taken' | 'taken' | 'refunded' | null
    amountTaken: number | null
    amountOver: number | null
    note: string | null
  }
  generatedAt: string
  generatedBy: string | null
  companyName: string
  verificationUrl: string | null
  qrCodeDataUrl: string | null
  plainText: string
}

function getSupabaseAdminClient() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceRoleKey) {
    throw new Error('Missing Supabase environment variables for receipt generation')
  }

  return createClient(url, serviceRoleKey)
}

function toNumeric(value: unknown) {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

async function fetchFamilyHeadInfo(
  supabase: ReturnType<typeof getSupabaseAdminClient>,
  applicationId: string,
) {
  const { data: application } = await supabase
    .from('applications')
    .select('family_head_id')
    .eq('id', applicationId)
    .maybeSingle()

  if (!application?.family_head_id) {
    return { familyHeadName: null, contactNumber: null }
  }

  const { data: head } = await supabase
    .from('applicants')
    .select('first_name, last_name, phone_number')
    .eq('id', application.family_head_id)
    .maybeSingle()

  const fullName = `${head?.first_name || ''} ${head?.last_name || ''}`.trim() || null
  return {
    familyHeadName: fullName,
    contactNumber: head?.phone_number || null,
  }
}

function generatePin(length = RECEIPT_PIN_LENGTH) {
  return generateSecureNumericCode(length)
}

function buildVerificationUrl(trackingNumber: string | null, receiptPin: string) {
  if (!RECEIPT_VERIFY_BASE_URL || !trackingNumber) return null
  const base = RECEIPT_VERIFY_BASE_URL.replace(/\/$/, '')
  return `${base}/receipts/verify?trackingNumber=${encodeURIComponent(trackingNumber)}&pin=${encodeURIComponent(receiptPin)}`
}

function buildApplicationBoundReceiptNumber(
  applicationId: string,
  generatedAt: string,
  receiptPin: string,
) {
  const appToken = applicationId.replace(/-/g, '').slice(0, 8).toUpperCase() || 'APP'
  const date = new Date(generatedAt)
  const dateToken = Number.isNaN(date.getTime())
    ? generatedAt.slice(2, 10).replace(/-/g, '')
    : `${date.getUTCFullYear().toString().slice(-2)}${String(date.getUTCMonth() + 1).padStart(2, '0')}${String(date.getUTCDate()).padStart(2, '0')}`
  return `RC-${appToken}-${dateToken}-${receiptPin}`
}

async function resolveNadraData(serviceRecordId: string): Promise<ResolvedSourceData> {
  const supabase = getSupabaseAdminClient()
  const { data, error } = await supabase
    .from('nadra_services')
    .select(
      `
      id,
      application_id,
      applicant_id,
      service_type,
      tracking_number,
      application_pin,
      applicants(first_name, last_name, phone_number, email),
      nicop_cnic_details(service_option)
    `,
    )
    .eq('id', serviceRecordId)
    .single()

  if (error || !data) throw new Error('NADRA service not found for receipt')

  const applicant = Array.isArray(data.applicants) ? data.applicants[0] : data.applicants
  const serviceDetail = Array.isArray(data.nicop_cnic_details)
    ? data.nicop_cnic_details[0]
    : data.nicop_cnic_details

  const first = applicant?.first_name || ''
  const last = applicant?.last_name || ''
  const applicantName = `${first} ${last}`.trim()
  const serviceOption = serviceDetail?.service_option || null

  let costPrice = null
  let salePrice = null
  if (data.service_type) {
    let pricingQuery = supabase
      .from('nadra_pricing')
      .select('cost_price, sale_price')
      .eq('service_type', data.service_type)
      .eq('is_active', true)
      .limit(1)

    if (serviceOption) {
      pricingQuery = pricingQuery.eq('service_option', serviceOption)
    }

    const { data: pricing } = await pricingQuery.maybeSingle()
    costPrice = toNumeric(pricing?.cost_price)
    salePrice = toNumeric(pricing?.sale_price)
  }

  const familyHead = await fetchFamilyHeadInfo(supabase, data.application_id)

  return {
    applicationId: data.application_id,
    applicantId: data.applicant_id,
    applicantName,
    familyHeadName: familyHead.familyHeadName,
    contactNumber: familyHead.contactNumber || applicant?.phone_number || null,
    serviceName: data.service_type || 'NADRA',
    processingSpeed: serviceOption || 'Standard',
    phone: applicant?.phone_number || null,
    email: applicant?.email || null,
    trackingNumber: data.tracking_number || null,
    applicationPin: data.application_pin || null,
    serviceDescription: serviceOption
      ? `${data.service_type || 'NADRA'} - ${serviceOption}`
      : data.service_type,
    costPrice,
    salePrice,
  }
}

async function resolvePkPassportData(serviceRecordId: string): Promise<ResolvedSourceData> {
  const supabase = getSupabaseAdminClient()
  const { data, error } = await supabase
    .from('pakistani_passport_applications')
    .select(
      `
      id,
      application_id,
      applicant_id,
      application_type,
      category,
      speed,
      page_count,
      payment_status,
      payment_amount,
      payment_note,
      applications(tracking_number),
      applicants(first_name, last_name, phone_number, email)
    `,
    )
    .eq('id', serviceRecordId)
    .single()

  if (error || !data) throw new Error('Pakistani passport application not found for receipt')

  const applicant = Array.isArray(data.applicants) ? data.applicants[0] : data.applicants
  const application = Array.isArray(data.applications) ? data.applications[0] : data.applications

  const first = applicant?.first_name || ''
  const last = applicant?.last_name || ''
  const applicantName = `${first} ${last}`.trim()

  const { data: pricing } = await supabase
    .from('pk_passport_pricing')
    .select('cost_price, sale_price')
    .eq('application_type', data.application_type)
    .eq('category', data.category)
    .eq('speed', data.speed)
    .eq('pages', data.page_count)
    .eq('is_active', true)
    .limit(1)
    .maybeSingle()

  const salePrice = toNumeric(pricing?.sale_price)
  const paymentAmount = toNumeric(data.payment_amount)
  const payment = {
    status: data.payment_status,
    amountTaken: paymentAmount,
    amountOver:
      paymentAmount !== null && salePrice !== null
        ? Math.max(0, Math.round((paymentAmount - salePrice) * 100) / 100)
        : null,
    note: data.payment_note,
  }
  return {
    applicationId: data.application_id,
    applicantId: data.applicant_id,
    applicantName,
    familyHeadName: null,
    contactNumber: applicant?.phone_number || null,
    serviceName: data.application_type || 'Pakistani Passport',
    processingSpeed: data.speed || 'Standard',
    phone: applicant?.phone_number || null,
    email: applicant?.email || null,
    trackingNumber: application?.tracking_number || null,
    applicationPin: null,
    serviceDescription: [data.application_type, data.category, data.speed, data.page_count]
      .filter(Boolean)
      .join(' / '),
    costPrice: toNumeric(pricing?.cost_price),
    salePrice,
    ...(data.payment_status !== 'unknown' ||
    paymentAmount !== null ||
    Boolean(data.payment_note)
      ? { payment }
      : {}),
  }
}

async function resolveGbPassportData(serviceRecordId: string): Promise<ResolvedSourceData> {
  const supabase = getSupabaseAdminClient()
  const { data, error } = await supabase
    .from('british_passport_applications')
    .select(
      `
      id,
      application_id,
      applicant_id,
      age_group,
      pages,
      service_type,
      pex_number,
      cost_price,
      sale_price,
      applications(tracking_number),
      applicants(first_name, last_name, phone_number, email)
    `,
    )
    .eq('id', serviceRecordId)
    .single()

  if (error || !data) throw new Error('British passport application not found for receipt')

  const applicant = Array.isArray(data.applicants) ? data.applicants[0] : data.applicants
  const application = Array.isArray(data.applications) ? data.applications[0] : data.applications

  const first = applicant?.first_name || ''
  const last = applicant?.last_name || ''
  const applicantName = `${first} ${last}`.trim()

  return {
    applicationId: data.application_id,
    applicantId: data.applicant_id,
    applicantName,
    familyHeadName: null,
    contactNumber: applicant?.phone_number || null,
    serviceName: 'British Passport',
    processingSpeed: data.service_type || 'Standard',
    phone: applicant?.phone_number || null,
    email: applicant?.email || null,
    trackingNumber: data.pex_number || application?.tracking_number || null,
    applicationPin: null,
    serviceDescription: [data.age_group, data.service_type, data.pages].filter(Boolean).join(' / '),
    costPrice: toNumeric(data.cost_price),
    salePrice: toNumeric(data.sale_price),
  }
}

async function resolveVisaData(serviceRecordId: string): Promise<ResolvedSourceData> {
  const supabase = getSupabaseAdminClient()
  const { data, error } = await supabase
    .from('visa_applications')
    .select(
      `
      id,
      applicant_id,
      internal_tracking_number,
      external_application_number,
      validity,
      base_price,
      customer_price,
      cost_currency,
      applicants(first_name, last_name, phone_number, email),
      visa_countries(name),
      visa_types(name)
    `,
    )
    .eq('id', serviceRecordId)
    .single()

  if (error || !data) throw new Error('Visa application not found for receipt')

  const applicant = Array.isArray(data.applicants) ? data.applicants[0] : data.applicants
  const country = Array.isArray(data.visa_countries) ? data.visa_countries[0] : data.visa_countries
  const visaType = Array.isArray(data.visa_types) ? data.visa_types[0] : data.visa_types
  const applicantName = `${applicant?.first_name || ''} ${applicant?.last_name || ''}`.trim()
  const countryName = country?.name || null
  const visaTypeName = visaType?.name || null

  return {
    // Visa records are standalone applications rather than children of `applications`.
    applicationId: data.id,
    applicantId: data.applicant_id,
    applicantName,
    familyHeadName: null,
    contactNumber: applicant?.phone_number || null,
    serviceName: countryName
      ? `${countryName} Visa${visaTypeName ? ` (${visaTypeName})` : ''}`
      : visaTypeName
        ? `Visa - ${visaTypeName}`
        : 'Visa',
    processingSpeed: data.validity || null,
    phone: applicant?.phone_number || null,
    email: applicant?.email || null,
    trackingNumber: data.internal_tracking_number || data.external_application_number || null,
    applicationPin: null,
    serviceDescription: [countryName, visaTypeName].filter(Boolean).join(' / ') || null,
    costPrice: toNumeric(data.base_price),
    salePrice: toNumeric(data.customer_price),
    currency: data.cost_currency || RECEIPT_DEFAULT_CURRENCY,
  }
}

async function resolveSourceData(serviceType: ReceiptServiceType, serviceRecordId: string) {
  if (serviceType === 'nadra') return resolveNadraData(serviceRecordId)
  if (serviceType === 'pk_passport') return resolvePkPassportData(serviceRecordId)
  if (serviceType === 'gb_passport') return resolveGbPassportData(serviceRecordId)
  return resolveVisaData(serviceRecordId)
}

export async function generateReceipt(params: GenerateReceiptParams): Promise<GeneratedReceipt> {
  const source = await resolveSourceData(params.serviceType, params.serviceRecordId)
  const usesPin = params.serviceType === 'nadra'
  const receiptPin = usesPin ? generatePin() : ''
  const verificationUrl = usesPin ? buildVerificationUrl(source.trackingNumber, receiptPin) : null
  const fallbackToken = crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()
  const qrPayload =
    verificationUrl ||
    [
      source.serviceName || params.serviceType,
      `Type: ${params.serviceType}`,
      source.trackingNumber ? `Tracking: ${source.trackingNumber}` : null,
      usesPin ? `PIN: ${receiptPin}` : null,
    ]
      .filter(Boolean)
      .join(' | ')

  let qrCodeDataUrl: string | null = null
  try {
    qrCodeDataUrl = await QRCode.toDataURL(qrPayload)
  } catch (error) {
    console.warn('[Receipt] QR generation failed:', error)
  }
  const generatedAt = new Date().toISOString()
  const receiptNumber = buildApplicationBoundReceiptNumber(
    source.applicationId,
    generatedAt,
    receiptPin || fallbackToken,
  )

  const receipt: GeneratedReceipt = {
    id: buildReceiptIdempotencyId({
      serviceType: params.serviceType,
      serviceRecordId: params.serviceRecordId,
      receiptType: params.receiptType,
    }),
    receiptNumber,
    applicationId: source.applicationId,
    applicantId: source.applicantId,
    applicantName: source.applicantName,
    familyHeadName: source.familyHeadName,
    contactNumber: source.contactNumber,
    serviceName: source.serviceName,
    processingSpeed: source.processingSpeed,
    phone: source.phone,
    email: source.email,
    serviceType: params.serviceType,
    receiptType: params.receiptType,
    trackingNumber: source.trackingNumber,
    applicationPin: source.applicationPin,
    receiptPin,
    pricing: {
      serviceDescription: source.serviceDescription,
      costPrice: source.costPrice,
      salePrice: source.salePrice,
      currency: source.currency || RECEIPT_DEFAULT_CURRENCY,
    },
    ...(source.payment ? { payment: source.payment } : {}),
    generatedAt,
    generatedBy: params.generatedBy || null,
    companyName: RECEIPT_COMPANY_NAME,
    verificationUrl,
    qrCodeDataUrl,
    plainText: '',
  }

  receipt.plainText = buildReceiptPlainText(receipt)

  // Persist best-effort so verify/list APIs can work when schema is available.
  const persistResult = await persistGeneratedReceipt({
    receipt,
    serviceRecordId: params.serviceRecordId,
  })
  if (persistResult.receipt) return persistResult.receipt
  if (!persistResult.persisted && persistResult.reason) {
    console.warn(
      '[Receipt] Persistence skipped; retry deduplication is unavailable:',
      persistResult.reason,
    )
  }

  return receipt
}

type StatusTriggerParams = {
  serviceType: ReceiptServiceType
  serviceRecordId: string
  status?: string | null
  isRefunded?: boolean
  generatedBy?: string | null
}

function normalizeStatus(status: string | null | undefined) {
  return String(status || '')
    .trim()
    .toLowerCase()
}

export async function tryGenerateReceiptForStatusTrigger({
  serviceType,
  serviceRecordId,
  status,
  isRefunded,
  generatedBy,
}: StatusTriggerParams) {
  const normalized = normalizeStatus(status)

  let receiptType: ReceiptType | null = null

  if (isRefunded) {
    receiptType = 'refund'
  } else if (serviceType === 'nadra' && normalized === 'submitted') {
    receiptType = 'submission'
  } else if (serviceType === 'pk_passport' && normalized === 'biometrics taken') {
    receiptType = 'biometrics'
  } else if (serviceType === 'pk_passport' && normalized === 'collected') {
    receiptType = 'collection'
  } else if (serviceType === 'gb_passport' && normalized === 'pending submission') {
    receiptType = 'submission'
  }

  if (!receiptType) return null

  try {
    return await generateReceipt({
      serviceType,
      serviceRecordId,
      receiptType,
      generatedBy,
    })
  } catch (error) {
    console.warn('[Receipt] Auto-generation failed:', error)
    return null
  }
}
