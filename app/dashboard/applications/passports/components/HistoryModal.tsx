/**
 * Module: app/dashboard/applications/passports/components/HistoryModal.tsx
 * Dashboard module for applications/passports/components/HistoryModal.tsx.
 */

import React, { useEffect, useRef, useState } from 'react'

type StatusHistoryEntry = {
  id?: string
  entryType?: 'status' | 'remark'
  status: string
  description?: string
  changed_by?: string
  date?: string
}

type HistoryModalProps = {
  open: boolean
  onClose: () => void
  trackingNumber?: string
  statusHistory: StatusHistoryEntry[]
  savingRemark: boolean
  onSaveRemark: (details: string) => Promise<boolean>
}

export default function HistoryModal({
  open,
  onClose,
  trackingNumber,
  statusHistory,
  savingRemark,
  onSaveRemark,
}: HistoryModalProps) {
  const [remark, setRemark] = useState('')
  const dialogRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    setRemark('')
  }, [trackingNumber])

  useEffect(() => {
    if (!open) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialogRef.current?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  if (!open) return null
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Status timeline for ${trackingNumber}`}
        className="bg-white p-6 rounded-xl shadow-2xl w-full max-w-2xl max-h-[80vh] overflow-y-auto"
        tabIndex={-1}
      >
        <h3 className="font-bold text-xl text-slate-800 mb-1">Status Timeline</h3>
        <p className="text-sm text-slate-500 mb-6">
          Tracking: <span className="font-mono font-bold text-slate-700">{trackingNumber}</span>
        </p>

        {statusHistory?.length === 0 ? (
          <p className="text-center text-slate-400 py-8" role="status" aria-live="polite">
            No status updates recorded yet.
          </p>
        ) : (
          <div className="relative">
            <div className="absolute left-6 top-3 bottom-3 w-0.5 bg-slate-200"></div>

            <div className="space-y-6">
              {statusHistory.map((entry, idx: number) => (
                <div key={entry.id || idx} className="relative pl-16">
                  <div
                    className={`absolute left-4 top-1 w-5 h-5 rounded-full border-4 border-white shadow-md ${idx === 0 ? 'bg-green-500' : 'bg-blue-400'}`}
                  ></div>

                  <div className="bg-slate-50 rounded-lg p-4 shadow-sm hover:shadow-md transition-shadow">
                    <div className="flex items-start justify-between mb-2">
                      <div>
                        <div className="font-bold text-lg text-slate-800">
                          {entry.entryType === 'remark' ? 'Tracking note' : entry.status}
                        </div>
                        {entry.description && (
                          <div className="text-sm text-slate-600 mt-1">{entry.description}</div>
                        )}
                      </div>
                      {idx === 0 && entry.entryType !== 'remark' && (
                        <span className="bg-green-100 text-green-700 text-xs font-bold px-2 py-1 rounded-full">
                          Current
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-xs text-slate-500">
                      {entry.changed_by && (
                        <span className="flex items-center gap-1">
                          <span className="font-medium text-slate-700">👤 {entry.changed_by}</span>
                        </span>
                      )}
                      <span className="flex items-center gap-1">
                        <span>🕒</span>
                        <span>
                          {entry.date ? new Date(entry.date).toLocaleString() : 'Unknown time'}
                        </span>
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <form
          className="mt-8 border-t border-slate-100 pt-5"
          onSubmit={async (event) => {
            event.preventDefault()
            if (!remark.trim() || savingRemark) return
            if (await onSaveRemark(remark.trim())) setRemark('')
          }}
        >
          <label
            htmlFor="passport-tracking-remark"
            className="block text-sm font-semibold text-slate-700"
          >
            Add tracking note
          </label>
          <textarea
            id="passport-tracking-remark"
            value={remark}
            onChange={(event) => setRemark(event.target.value)}
            maxLength={2000}
            rows={3}
            placeholder="Add an update between status changes"
            className="mt-2 w-full rounded-lg border border-slate-200 p-3 text-sm text-slate-700 outline-none focus:border-green-500 focus:ring-2 focus:ring-green-100"
          />
          <button
            type="submit"
            disabled={!remark.trim() || savingRemark}
            className="mt-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {savingRemark ? 'Saving…' : 'Add note to tracking'}
          </button>
        </form>

        <button
          onClick={onClose}
          className="w-full mt-6 py-3 bg-slate-800 text-white font-bold rounded-lg hover:bg-slate-900 transition"
          type="button"
          aria-label="Close status timeline"
        >
          Close
        </button>
      </div>
    </div>
  )
}
