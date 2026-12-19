import type { TravelPackageDocument } from '@/app/types/packages'

export function normalizePackagePortalReference(value: unknown) {
  if (typeof value !== 'string') return ''
  const normalized = value
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9-]/g, '')
  return /^[A-Z0-9]{6}$/.test(normalized) ? `PT-${normalized}` : normalized
}

function normalizeSurname(value: unknown) {
  return typeof value === 'string'
    ? value
        .trim()
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^\p{L}'-]/gu, '')
    : ''
}

export function packagePortalSurnameMatches(
  submitted: unknown,
  customerName: unknown,
  configuredLastName: unknown,
) {
  const suppliedSurname = normalizeSurname(submitted)
  if (!suppliedSurname) return false
  const candidates = [customerName, configuredLastName]
    .flatMap((value) => {
      if (typeof value !== 'string' || !value.trim()) return []
      const words = value.trim().split(/\s+/)
      return [value, words.at(-1)]
    })
    .map(normalizeSurname)
    .filter(Boolean)
  return candidates.includes(suppliedSurname)
}

export function createPublicPackageDocument(
  document: TravelPackageDocument,
  signedUrl: string,
  previewUrl?: string,
) {
  return {
    id: document.id,
    package_id: document.package_id,
    category: document.category,
    title: document.title,
    file_name: document.file_name,
    file_size: document.file_size,
    file_type: document.file_type,
    status: document.status,
    customer_visible: document.customer_visible,
    released_at: document.released_at,
    public_notes: document.public_notes,
    created_at: document.created_at,
    signed_url: signedUrl,
    preview_url: previewUrl || signedUrl,
  }
}

export function createPublicTransportVoucher<T extends Record<string, unknown>>(
  voucher: T | null | undefined,
) {
  if (!voucher) return null
  const voucherData = voucher.voucher_data
  if (!voucherData || typeof voucherData !== 'object' || Array.isArray(voucherData)) {
    return { ...voucher, voucher_data: null }
  }

  const { internalNotes: _internalNotes, ...publicVoucherData } = voucherData as Record<
    string,
    unknown
  >
  if (Array.isArray(publicVoucherData.routeAssignments)) {
    publicVoucherData.routeAssignments = publicVoucherData.routeAssignments.map((route) => {
      const candidate = route && typeof route === 'object' ? (route as Record<string, unknown>) : {}
      const { supplierName: _supplierName, ...publicRoute } = candidate
      return publicRoute
    })
  }
  return { ...voucher, voucher_data: publicVoucherData }
}
