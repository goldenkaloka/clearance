import { useEffect, useState } from 'react'
import { CheckCircle2, FileText, UploadCloud } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { signedDocUrl } from '../lib/storage'
import { Card } from './ui'

const ALLOWED = ['image/jpeg', 'image/png', 'application/pdf']

export function LibraryReceipt({
  requestId,
  value,
  onUploaded,
}: {
  requestId: string
  value: string | null
  onUploaded: (url: string) => void
}) {
  const { profile } = useAuth()
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [viewHref, setViewHref] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    if (!value) {
      setViewHref(null)
      return
    }
    void signedDocUrl('student-documents', value).then((url) => {
      if (active) setViewHref(url)
    })
    return () => {
      active = false
    }
  }, [value])

  async function handleFile(file: File) {
    if (!profile) return
    setError(null)

    if (!ALLOWED.includes(file.type)) {
      setError('Receipt must be JPG, PNG, or PDF.')
      return
    }
    if (file.size > 8 * 1024 * 1024) {
      setError('Receipt file too large. Max 8MB.')
      return
    }

    setUploading(true)
    const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
    const path = `${profile.id}/library-receipt-${Date.now()}-${safe}`
    const { error: uploadError } = await supabase.storage
      .from('student-documents')
      .upload(path, file, { contentType: file.type, upsert: true })

    if (uploadError) {
      setError(`Upload failed: ${uploadError.message}`)
      setUploading(false)
      return
    }

    const url = supabase.storage.from('student-documents').getPublicUrl(path).data.publicUrl
    const { error: rpcError } = await supabase.rpc('attach_library_receipt', {
      p_request_id: requestId,
      p_receipt_url: url,
    })

    if (rpcError) {
      // The helper function may not exist on older projects yet.
      const { error: updateError } = await supabase
        .from('clearance_requests')
        .update({ library_receipt_url: url })
        .eq('id', requestId)
        .eq('student_user_id', profile.id)

      if (updateError) {
        setError(`Could not save receipt: ${rpcError.message}`)
        setUploading(false)
        return
      }
    }

    onUploaded(url)
    setUploading(false)
  }

  const hasReceipt = Boolean(value)

  return (
    <Card className={hasReceipt ? '' : 'border-amber-200 bg-amber-50'}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
            hasReceipt ? 'bg-emerald-100 text-emerald-600' : 'bg-amber-100 text-amber-600'
          }`}
        >
          {hasReceipt ? <CheckCircle2 className="h-5 w-5" /> : <FileText className="h-5 w-5" />}
        </div>

        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">
            Library receipt
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
              TZS 1,800
            </span>
          </p>
          <p className={`mt-0.5 text-xs leading-relaxed ${hasReceipt ? 'text-slate-500' : 'text-amber-800'}`}>
            {hasReceipt
              ? 'Uploaded. You can view or replace it at any time.'
              : 'Not uploaded yet — attach your library clearance receipt so we can continue.'}
          </p>
          {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {hasReceipt && viewHref && (
            <a
              href={viewHref}
              target="_blank"
              rel="noreferrer"
              className="rounded-full border border-brand-200 px-4 py-2 text-xs font-semibold text-brand-700 transition hover:border-brand-900 hover:text-brand-900"
            >
              View
            </a>
          )}
          <label
            className={`inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold text-white transition ${
              uploading ? 'bg-brand-300' : 'bg-black hover:bg-brand-800'
            }`}
          >
            <UploadCloud className={`h-3.5 w-3.5 ${uploading ? 'animate-pulse' : ''}`} />
            {uploading ? 'Uploading…' : hasReceipt ? 'Replace' : 'Upload receipt'}
            <input
              type="file"
              accept="image/jpeg,image/png,application/pdf"
              className="hidden"
              disabled={uploading}
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void handleFile(file)
                e.target.value = ''
              }}
            />
          </label>
        </div>
      </div>
    </Card>
  )
}
