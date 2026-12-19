/**
 * Visa Applications Client
 * Manages visa table interactions, attention-mode filtering,
 * metadata-driven form behavior, and save/update flows.
 */
'use client'

import { useState, useEffect, useMemo, useCallback } from 'react'
import { FileText, Plus, ChevronDown, Search } from 'lucide-react'
import { toast } from 'sonner'
import { useRouter, useSearchParams } from 'next/navigation'
import { useReceipt, type GeneratedReceipt } from '@/hooks'
import ReceiptViewerModal from '@/app/dashboard/applications/components/ReceiptViewerModal'
import VisaForm from './components/VisaForm'
import { loadVisaMetadata, saveVisaApplication } from '@/lib/visaApi'
import { VISA_TABLE_COLUMNS } from '@/lib/visaTableConfig'
import type {
  SaveVisaApplicationPayload,
  VisaApplicationRecord,
  VisaApplicationsClientProps,
  VisaFormState,
  VisaMetadata,
} from '@/app/types/visa'

export default function VisaApplicationsClient({
  initialData,
  currentUserId,
}: VisaApplicationsClientProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const attentionMode = searchParams.get('focus') === 'attention'
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [editingItem, setEditingItem] = useState<VisaApplicationRecord | null>(null)
  const [metadata, setMetadata] = useState<VisaMetadata>({ countries: [], types: [] })
  const [activeReceipt, setActiveReceipt] = useState<GeneratedReceipt | null>(null)
  const [generatingReceiptId, setGeneratingReceiptId] = useState<string | null>(null)
  const { generateReceipt, loading: receiptLoading } = useReceipt()

  const loadMetadata = useCallback(async () => {
    try {
      const data = await loadVisaMetadata()
      setMetadata(data)
    } catch (err) {
      console.error('Failed to load metadata')
    }
  }, [])

  useEffect(() => {
    void Promise.resolve().then(loadMetadata)
  }, [loadMetadata])

  // Refresh metadata whenever the form is opened (e.g., after seeding)
  useEffect(() => {
    if (isFormOpen) {
      void Promise.resolve().then(loadMetadata)
    }
  }, [isFormOpen, loadMetadata])

  const handleGenerateReceipt = async (item: VisaApplicationRecord) => {
    setGeneratingReceiptId(item.id)
    try {
      const payload = await generateReceipt({
        serviceType: 'visa',
        serviceRecordId: item.id,
        receiptType: 'submission',
      })
      setActiveReceipt(payload.receipt)
      toast.success('Visa application copy opened')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to generate visa receipt')
    } finally {
      setGeneratingReceiptId(null)
    }
  }

  const handleSave = async (data: VisaFormState) => {
    try {
      const payload: SaveVisaApplicationPayload = {
        ...data,
        countryId: data.countryId ? Number(data.countryId) : null,
        currentUserId,
      }
      if (!payload.countryId) {
        toast.error('Please select a country')
        return
      }

      await saveVisaApplication(payload)

      toast.success('Visa Application Saved')
      await loadMetadata()
      setIsFormOpen(false)
      setEditingItem(null)
      router.refresh()
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'Failed to save application')
    }
  }

  const searchTokens = useMemo(
    () =>
      searchTerm
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .filter(Boolean),
    [searchTerm],
  )

  const rows = useMemo(
    () =>
      (initialData || []).filter((item) => {
        const searchable = [
          item.applicants?.first_name,
          item.applicants?.last_name,
          item.applicants?.nationality,
          item.passport_number_used,
          item.visa_countries?.name,
          item.visa_types?.name,
          item.internal_tracking_number,
          item.validity,
          item.status,
        ]
          .filter(Boolean)
          .join(' ')
          .normalize('NFKD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
        const matchesSearch = searchTokens.every((token) => searchable.includes(token))
        const matchesAttention = !attentionMode || (item?.status || 'Pending') === 'Pending'
        return matchesSearch && matchesAttention
      }),
    [initialData, attentionMode, searchTokens],
  )

  return (
    <div className="space-y-6">
      {attentionMode && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800">
          Attention mode is active: showing only records with status Pending.
        </div>
      )}

      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Visa Applications</h1>
          <p className="text-slate-500 text-sm">Manage visa applications and track processing</p>
        </div>
        <button
          onClick={() => {
            setEditingItem(null)
            setIsFormOpen(!isFormOpen)
          }}
          className="bg-purple-600 text-white px-5 py-2.5 rounded-lg font-bold text-sm hover:bg-purple-700 flex items-center gap-2 shadow-md shadow-purple-100"
        >
          {isFormOpen ? <ChevronDown className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          {isFormOpen ? 'Hide Form' : 'New Application'}
        </button>
      </div>

      <VisaForm
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false)
          setEditingItem(null)
        }}
        data={editingItem}
        currentUserId={currentUserId}
        onSave={handleSave}
        metadata={metadata}
      />

      <div className="relative max-w-xl">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={searchTerm}
          onChange={(event) => setSearchTerm(event.target.value)}
          placeholder="Search name, passport, country, tracking or status"
          aria-label="Search visa applications"
          className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-4 text-sm outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-100"
        />
      </div>

      {/* Table View */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-50 text-slate-500 text-[11px] uppercase font-bold border-b border-slate-100">
              <tr>
                {VISA_TABLE_COLUMNS.map((col) => (
                  <th key={col.key} className="p-4">
                    {col.label}
                  </th>
                ))}
                <th className="p-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={VISA_TABLE_COLUMNS.length + 1}
                    className="p-12 text-center text-slate-400 italic"
                  >
                    No visa applications yet. Click &quot;New Application&quot; to create one.
                  </td>
                </tr>
              ) : (
                rows.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50 transition-colors group">
                    {/* Applicant */}
                    <td className="p-4">
                      <div className="font-semibold text-slate-800 text-sm">
                        {item.applicants?.first_name} {item.applicants?.last_name}
                      </div>
                      <div className="text-xs text-slate-400 font-mono">
                        {item.passport_number_used}
                      </div>
                    </td>
                    {/* Nationality */}
                    <td className="p-4 text-sm text-slate-600">
                      {item.applicants?.nationality || '-'}
                    </td>
                    {/* Country */}
                    <td className="p-4 text-sm text-slate-600">
                      {item.visa_countries?.name || '-'}
                    </td>
                    {/* Visa Type */}
                    <td className="p-4 text-sm text-slate-600">{item.visa_types?.name || '-'}</td>
                    {/* Validity */}
                    <td className="p-4 text-sm text-slate-600">{item.validity || '-'}</td>
                    {/* App No */}
                    <td className="p-4 text-sm text-slate-600 font-mono">
                      {item.internal_tracking_number || '-'}
                    </td>
                    {/* Price */}
                    <td className="p-4 text-sm font-semibold text-slate-800">
                      £{(item.customer_price ?? 0).toFixed(2)}
                    </td>
                    {/* Status */}
                    <td className="p-4">
                      {(() => {
                        const statusColors: Record<string, string> = {
                          Pending: 'bg-yellow-50 text-yellow-700 border-yellow-200',
                          Approved: 'bg-green-50 text-green-700 border-green-200',
                          Rejected: 'bg-red-50 text-red-700 border-red-200',
                          Processing: 'bg-blue-50 text-blue-700 border-blue-200',
                        }
                        const colors =
                          statusColors[item.status] || 'bg-slate-50 text-slate-700 border-slate-200'
                        return (
                          <span
                            className={`text-xs font-semibold px-2 py-1 rounded border ${colors}`}
                          >
                            {item.status}
                          </span>
                        )
                      })()}
                    </td>
                    {/* Action */}
                    <td className="p-4">
                      <div className="flex justify-end gap-3">
                        <button
                          type="button"
                          onClick={() => void handleGenerateReceipt(item)}
                          disabled={receiptLoading}
                          aria-label={`Open application copy for ${item.applicants?.first_name || 'visa applicant'}`}
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          {generatingReceiptId === item.id ? 'Opening…' : 'Application copy'}
                        </button>
                        <button
                          onClick={() => {
                            setEditingItem(item)
                            setIsFormOpen(true)
                          }}
                          className="text-xs text-purple-600 hover:text-purple-800 font-medium"
                        >
                          Edit
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      <ReceiptViewerModal
        isOpen={Boolean(activeReceipt)}
        onClose={() => setActiveReceipt(null)}
        receipt={activeReceipt}
      />
    </div>
  )
}
