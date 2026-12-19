/**
 * Module: app/dashboard/applications/nadra/components/HistoryModal.tsx
 * Dashboard module for applications/nadra/components/HistoryModal.tsx.
 */

import { useEffect, useRef, useState } from 'react'
import type { NadraApplication, NadraHistoryEntry } from '@/app/types/nadra'

interface HistoryModalProps {
  isOpen: boolean
  selectedHistory: NadraApplication | null
  historyLogs: NadraHistoryEntry[]
  loadingHistory: boolean
  savingRemark: boolean
  onSaveRemark: (details: string) => Promise<boolean>
  onClose: () => void
}

export default function HistoryModal({
  isOpen,
  selectedHistory,
  historyLogs,
  loadingHistory,
  savingRemark,
  onSaveRemark,
  onClose,
}: HistoryModalProps) {
  const [remark, setRemark] = useState('')
  const dialogRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    setRemark('')
  }, [selectedHistory?.id])

  useEffect(() => {
    if (!isOpen) return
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
  }, [isOpen])

  if (!isOpen || !selectedHistory) return null

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in duration-200">
      <div
        ref={dialogRef}
        className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
        role="dialog"
        aria-modal="true"
        aria-label="Status history"
        tabIndex={-1}
      >
        <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50">
          <div>
            <h3 className="font-bold text-slate-800">Status History</h3>
            <p className="text-xs text-slate-500 font-mono mt-1">
              Tracking: {selectedHistory.tracking_number}
            </p>
          </div>
          <button
            onClick={onClose}
            className="h-8 w-8 flex items-center justify-center rounded-full hover:bg-slate-200 transition text-slate-400"
            type="button"
            aria-label="Close history"
          >
            ✕
          </button>
        </div>

        <div className="p-6 overflow-y-auto">
          {loadingHistory ? (
            <div
              className="text-center py-8 text-slate-400 text-sm"
              role="status"
              aria-live="polite"
            >
              Loading history...
            </div>
          ) : historyLogs.length === 0 ? (
            <div
              className="text-center py-8 text-slate-400 text-sm italic"
              role="status"
              aria-live="polite"
            >
              No history recorded yet.
            </div>
          ) : (
            <div className="relative pl-4 border-l-2 border-slate-100 space-y-8 ml-2">
              {historyLogs.map((log, index) => (
                <div key={log.id} className="relative">
                  <div
                    className={`absolute -left-[23px] top-1 h-3 w-3 rounded-full border-2 border-white shadow-sm ${
                      log.entryType === 'complaint'
                        ? 'bg-amber-500 ring-4 ring-amber-50'
                        : log.entryType === 'refund'
                          ? 'bg-rose-500 ring-4 ring-rose-50'
                          : index === 0
                            ? 'bg-green-500 ring-4 ring-green-50'
                            : 'bg-slate-300'
                    }`}
                  />
                  <div className="flex justify-between items-start">
                    <div>
                      <p
                        className={`text-sm font-bold ${index === 0 ? 'text-slate-800' : 'text-slate-500'}`}
                      >
                        {log.entryType === 'complaint'
                          ? 'Complaint Launched'
                          : log.entryType === 'refund'
                            ? 'Refund Completed'
                            : log.entryType === 'remark'
                              ? 'Tracking note'
                              : log.status || 'Status update'}
                      </p>
                      {log.entryType === 'complaint' && (
                        <>
                          <p className="text-[11px] text-amber-700 mt-1 font-mono">
                            Complaint No: {log.complaintNumber}
                          </p>
                          {log.details && (
                            <p className="text-[11px] text-slate-600 mt-1 whitespace-pre-wrap">
                              {log.details}
                            </p>
                          )}
                        </>
                      )}
                      {log.entryType !== 'complaint' && log.details && (
                        <p className="text-[11px] text-slate-600 mt-1 whitespace-pre-wrap">
                          {log.details}
                        </p>
                      )}
                      <p className="text-[10px] text-slate-400 mt-0.5">by {log.changed_by}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] text-slate-400 font-mono">
                        {new Date(log.date).toLocaleDateString()}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {new Date(log.date).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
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
              htmlFor="nadra-tracking-remark"
              className="block text-sm font-semibold text-slate-700"
            >
              Add tracking note
            </label>
            <textarea
              id="nadra-tracking-remark"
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
        </div>

        <div className="p-4 bg-slate-50 border-t border-slate-100 text-center">
          <span className="text-[10px] text-slate-400">
            Current Status:{' '}
            <span className="font-bold text-slate-600">
              {Array.isArray(selectedHistory.nadra_services)
                ? selectedHistory.nadra_services[0]?.status
                : selectedHistory.nadra_services?.status}
            </span>
          </span>
        </div>
      </div>
    </div>
  )
}
