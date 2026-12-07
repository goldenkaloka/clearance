import { useState } from 'react'
import { Check, Copy, Hash } from 'lucide-react'
import { formatTzs, LIBRARY_CONTROL_NUMBER, LIBRARY_FEE_TZS } from '../lib/payments'

export function PaymentInstructions({ className = '' }: { className?: string }) {
  const [copied, setCopied] = useState(false)

  async function copyNumber() {
    try {
      await navigator.clipboard.writeText(LIBRARY_CONTROL_NUMBER)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard can be blocked (insecure origin, denied permission).
    }
  }

  return (
    <div className={`rounded-xl border border-brand-100 bg-brand-50 p-4 ${className}`}>
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-brand-700">
          <Hash className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-brand-900">
            Pay {formatTzs(LIBRARY_FEE_TZS)} library clearance fee
          </p>
          <p className="mt-1 text-xs leading-relaxed text-brand-500">
            Use this control number with M-Pesa, Tigo Pesa, Airtel Money or your bank, then upload the receipt below.
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="font-mono text-lg font-bold tracking-[0.08em] text-brand-900">
              {LIBRARY_CONTROL_NUMBER}
            </span>
            <button
              type="button"
              onClick={() => void copyNumber()}
              className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-white px-3 py-1.5 text-xs font-medium text-brand-700 transition hover:border-brand-900 hover:text-brand-900"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <p className="mt-1.5 text-[10px] uppercase tracking-[0.1em] text-brand-400">Payment control number</p>
        </div>
      </div>
    </div>
  )
}
