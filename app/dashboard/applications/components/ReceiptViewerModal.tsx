/**
 * HTML receipt viewer modal.
 */

'use client'

import { useRef, useState } from 'react'
import { ModalBase } from '@/components/ModalBase'
import { toast } from 'sonner'
import { toBlob } from 'html-to-image'
import { useReceipt, type GeneratedReceipt } from '@/hooks'
import ReceiptHistoryModal from './ReceiptHistoryModal'

type ReceiptViewerModalProps = {
  isOpen: boolean
  onClose: () => void
  receipt: GeneratedReceipt | null
}

function formatMoney(value: number | null, currency: string) {
  if (typeof value !== 'number' || Number.isNaN(value)) return 'N/A'
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: currency || 'GBP',
  }).format(value)
}

function formatSalePrice(receipt: GeneratedReceipt) {
  return formatMoney(receipt.pricing.salePrice, receipt.pricing.currency)
}

function formatGeneratedAt(value: string) {
  return new Date(value).toLocaleString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

function normalizeQrSource(value: string | null | undefined) {
  if (!value) return null
  const trimmed = value.trim()
  if (!trimmed) return null
  if (trimmed.startsWith('data:image/')) return trimmed
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed
  if (trimmed.startsWith('<svg')) {
    return `data:image/svg+xml;utf8,${encodeURIComponent(trimmed)}`
  }
  return null
}

const SERVICE_TYPE_LABELS: Record<GeneratedReceipt['serviceType'], string> = {
  nadra: 'NADRA',
  pk_passport: 'PK Passport',
  gb_passport: 'GB Passport',
  visa: 'Visa',
}

function supportsImageClipboard() {
  return (
    typeof navigator !== 'undefined' &&
    !!navigator.clipboard &&
    typeof navigator.clipboard.write === 'function' &&
    typeof window !== 'undefined' &&
    typeof window.ClipboardItem !== 'undefined'
  )
}

export default function ReceiptViewerModal({ isOpen, onClose, receipt }: ReceiptViewerModalProps) {
  const { markReceiptShared } = useReceipt()
  const [historyOpen, setHistoryOpen] = useState(false)
  const receiptCardRef = useRef<HTMLDivElement | null>(null)

  const qrSource = normalizeQrSource(receipt?.qrCodeDataUrl)
  const addressLine1 = process.env.NEXT_PUBLIC_RECEIPT_ADDRESS_LINE1 || 'Piyam Travels'
  const addressLine2 =
    process.env.NEXT_PUBLIC_RECEIPT_ADDRESS_LINE2 || 'Serving UK & International Clients'
  const isNadra = receipt?.serviceType === 'nadra'
  const isPkPassport = receipt?.serviceType === 'pk_passport'
  const isVisa = receipt?.serviceType === 'visa'
  const trackingLabel = receipt?.serviceType === 'gb_passport' ? 'PEX REF' : 'Tracking'

  const copyReceiptPreview = async () => {
    if (!receipt) {
      toast.error('No receipt selected')
      return
    }

    const card = receiptCardRef.current
    if (!card) {
      toast.error('Receipt preview is unavailable')
      return
    }

    if (!supportsImageClipboard()) {
      toast.error('Clipboard is unavailable on this device')
      return
    }

    try {
      const blob = await toBlob(card, {
        cacheBust: true,
        pixelRatio: 2,
        backgroundColor: '#ffffff',
      })

      if (!blob) {
        throw new Error('Screenshot generation returned no image data')
      }

      const ClipboardItemCtor = window.ClipboardItem
      await navigator.clipboard.write([
        new ClipboardItemCtor({
          'image/png': blob,
        }),
      ])

      await markReceiptShared({ receiptId: receipt.id, channel: 'clipboard-image' })
      toast.success(
        isVisa
          ? 'Visa application copy screenshot copied to clipboard'
          : 'Receipt screenshot copied to clipboard',
      )
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unknown clipboard error'
      if (process.env.NODE_ENV !== 'production') {
        console.error('Receipt screenshot copy failed:', error)
      }
      if (/NotAllowedError|permission/i.test(message)) {
        toast.error('Clipboard permission denied. Please allow clipboard access and try again.')
        return
      }
      toast.error('Failed to copy receipt screenshot. Try again or use a supported browser.')
    }
  }

  return (
    <ModalBase
      isOpen={isOpen}
      onClose={onClose}
      size="sm"
      title={isVisa ? 'Visa Application Copy' : 'Receipt Preview'}
    >
      {!receipt ? (
        <p className="text-sm text-slate-500">No receipt selected.</p>
      ) : (
        <div className="space-y-4">
          <div
            ref={receiptCardRef}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm font-mono text-[12px] leading-relaxed relative"
          >
            <button
              onClick={() => setHistoryOpen(true)}
              className="absolute right-3 top-3 h-7 w-7 rounded-full border border-slate-300 text-slate-600 hover:bg-slate-100"
              type="button"
              aria-label="Open receipt history"
              title="Receipt history"
            >
              📚
            </button>

            <div className="pr-10 text-center">
              {/* Brand asset is static and not layout-critical; next/image adds no value in this receipt canvas. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt="Piyam Travels logo" className="mx-auto h-10 w-auto" />
              <p className="mt-1 text-[11px] font-semibold">PIYAM TRAVELS</p>
              <p className="text-[10px] text-slate-600">{addressLine1}</p>
              <p className="text-[10px] text-slate-600">{addressLine2}</p>
              <p className="mt-1 border-t border-dashed border-slate-300 pt-1 text-[10px] text-slate-500">
                {isVisa ? 'APPLICATION COPY' : 'RECEIPT COPY'}
              </p>
            </div>

            <div className="mt-2 space-y-1">
              <p>Receipt No: {receipt.receiptNumber}</p>
              <p>Service Type: {SERVICE_TYPE_LABELS[receipt.serviceType]}</p>
              <p>Service: {receipt.serviceName || 'N/A'}</p>
              {isVisa ? (
                receipt.processingSpeed && <p>Validity: {receipt.processingSpeed}</p>
              ) : (
                <p>Processing: {receipt.processingSpeed || 'Standard'}</p>
              )}
              {isNadra && <p>Family Head: {receipt.familyHeadName || 'N/A'}</p>}
              <p>Contact: {receipt.contactNumber || receipt.phone || 'N/A'}</p>
              <p>Applicant: {receipt.applicantName || 'N/A'}</p>
              <p>
                {trackingLabel}: {receipt.trackingNumber || 'N/A'}
              </p>
              {isNadra && <p>PIN: {receipt.receiptPin || 'N/A'}</p>}
              <p>
                {isVisa ? 'Recorded agency price' : 'Price'}: {formatSalePrice(receipt)}
              </p>
              {isPkPassport && receipt.payment && (
                <>
                  <p>Payment: {receipt.payment.status || 'unknown'}</p>
                  <p>
                    Amount taken:{' '}
                    {formatMoney(receipt.payment.amountTaken, receipt.pricing.currency)}
                  </p>
                  {receipt.payment.amountOver !== null && (
                    <p>
                      Amount over:{' '}
                      {formatMoney(receipt.payment.amountOver, receipt.pricing.currency)}
                    </p>
                  )}
                  {receipt.payment.note && <p>Payment note: {receipt.payment.note}</p>}
                </>
              )}
              <p>Generated: {formatGeneratedAt(receipt.generatedAt)}</p>
              {isVisa && (
                <p className="mt-2 border-t border-dashed border-slate-300 pt-2 text-center text-[10px] font-semibold text-slate-600">
                  Visa application details only — not proof of payment.
                </p>
              )}
            </div>

            <div className="mt-3 border-t border-dashed border-slate-300 pt-2 text-center">
              <p className="text-[10px] text-slate-500">VERIFY QR</p>
              {qrSource ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qrSource}
                    alt="Receipt QR code"
                    className="mx-auto mt-1 h-24 w-24 rounded border border-slate-200 bg-white p-1"
                  />
                  <p className="mt-1 break-all text-[10px] text-slate-500">
                    {receipt.verificationUrl}
                  </p>
                </>
              ) : (
                <p className="mt-1 text-[10px] text-rose-600">
                  QR unavailable. Verify details manually.
                </p>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              onClick={onClose}
              className="px-3 py-2 rounded-md border border-slate-300 text-slate-700 hover:bg-slate-50"
              type="button"
            >
              Close
            </button>
            <button
              onClick={() => void copyReceiptPreview()}
              className="px-3 py-2 rounded-md bg-slate-900 text-white hover:bg-slate-800"
              type="button"
            >
              Copy Screenshot
            </button>
          </div>

          <ReceiptHistoryModal
            isOpen={historyOpen}
            onClose={() => setHistoryOpen(false)}
            applicantId={receipt.applicantId}
            serviceType={receipt.serviceType}
            title="Receipt History Logs"
          />
        </div>
      )}
    </ModalBase>
  )
}
