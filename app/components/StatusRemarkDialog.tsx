'use client'

import { useEffect, useState } from 'react'

export type PendingStatusRemark = { recordId: string; status: string }

export default function StatusRemarkDialog({
  pending,
  onClose,
  onSave,
  saving = false,
}: {
  pending: PendingStatusRemark | null
  onClose: () => void
  onSave: (remark: string) => void
  saving?: boolean
}) {
  const [remark, setRemark] = useState('')
  useEffect(() => {
    setRemark('')
  }, [pending?.recordId, pending?.status])
  if (!pending) return null

  const close = () => {
    setRemark('')
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
        <h2 className="text-lg font-bold text-slate-900">Add a tracking remark</h2>
        <p className="mt-1 text-sm text-slate-600">Status will be changed to {pending.status}.</p>
        <label htmlFor="status-remark" className="mt-4 block text-sm font-semibold text-slate-700">
          Remark <span className="font-normal text-slate-400">(optional)</span>
        </label>
        <textarea
          id="status-remark"
          value={remark}
          onChange={(event) => setRemark(event.target.value)}
          maxLength={2000}
          rows={4}
          placeholder="Add context for this status change"
          className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
        />
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={close}
            disabled={saving}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onSave(remark.trim())}
            disabled={saving}
            className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save status'}
          </button>
        </div>
      </div>
    </div>
  )
}
