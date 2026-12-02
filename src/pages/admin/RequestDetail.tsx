import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, MessageCircle } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { Button, Card, Badge, Textarea, Spinner, Alert, SectionHeader } from '../../components/ui'
import { formatDateTime, formatDate, friendlyDbError } from '../../lib/utils'
import { signedDocUrl } from '../../lib/storage'
import type { ClearanceRequest, ClearanceTask, AuditLog, Evidence } from '../../lib/types'
import { StageTimeline } from '../../components/StageTimeline'
import EvidenceList from '../../components/EvidenceList'

const WHATSAPP_NUMBER = '255616622485'

interface DetailRequest extends ClearanceRequest {
  clearance_tasks: ClearanceTask[]
}

function buildWhatsAppMessage(req: DetailRequest, passportHref: string | null): string {
  const studentProfile = req.student?.student_profiles?.[0]
  const name = req.student?.full_name ?? '—'
  const reg = req.student?.registration_number ?? studentProfile?.registration_number ?? '—'
  const programme = req.student?.programme ?? studentProfile?.programme ?? '—'
  const phone = req.student?.phone ?? '—'
  const status = req.status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())

  const lines = [
    '🎓 *CLEARANCE REQUEST*',
    '',
    `📋 *Request:* ${req.request_number}`,
    `👤 *Name:* ${name}`,
    `🪪 *Reg No:* ${reg}`,
    `📚 *Programme:* ${programme}`,
    `📞 *Phone:* ${phone}`,
    `📌 *Status:* ${status}`,
    `📅 *Submitted:* ${formatDate(req.created_at)}`,
  ]

  if (passportHref) {
    lines.push('')
    lines.push(`🖼️ *Passport Photo:*`)
    lines.push(passportHref)
  }

  return lines.join('\n')
}

export default function AdminRequestDetail() {
  const { id } = useParams()
  const [request, setRequest] = useState<DetailRequest | null>(null)
  const [audit, setAudit] = useState<AuditLog[]>([])
  const [evidence, setEvidence] = useState<Evidence[]>([])
  const [priority, setPriority] = useState<'normal' | 'high'>('normal')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [passportHref, setPassportHref] = useState<string | null>(null)

  const passportSource = request?.passport_photo_url

  useEffect(() => {
    let active = true
    if (!passportSource) { setPassportHref(null); return }
    void signedDocUrl('student-documents', passportSource).then((url) => {
      if (active) setPassportHref(url)
    })
    return () => { active = false }
  }, [passportSource])

  async function load() {
    if (!id) return
    const { data, error: requestError } = await supabase
      .from('clearance_requests')
      .select('*, student:profiles!clearance_requests_student_user_id_fkey(*, student_profiles(registration_number, programme)), clearance_tasks(*, stage:clearance_stages(id, name, "order"))')
      .eq('id', id)
      .maybeSingle()
    if (requestError) setError(friendlyDbError(requestError, 'Could not load this request.'))
    const row = data as DetailRequest | null
    setRequest(row)
    setPriority(row?.priority ?? 'normal')
    setNote(row?.current_note ?? '')

    const [{ data: auditData }, { data: evidenceData }] = await Promise.all([
      supabase.from('audit_logs').select('*').eq('request_id', id).order('created_at', { ascending: false }),
      supabase.from('evidence').select('*, task:clearance_tasks!inner(request_id)').eq('task.request_id', id).order('created_at', { ascending: false }),
    ])
    setAudit((auditData ?? []) as AuditLog[])
    setEvidence((evidenceData ?? []) as Evidence[])
    setLoading(false)
  }

  useEffect(() => { void load() }, [id])

  if (loading) return <Spinner />

  if (!request) {
    return (
      <div className="mx-auto max-w-md">
        <Card className="text-center">
          <p className="font-semibold text-slate-900">Request not found</p>
          <p className="mt-1 text-sm text-slate-500">It may have been removed.</p>
          <Link to="/admin/requests" className="mt-4 inline-block text-sm font-medium text-brand-600">
            Back to requests
          </Link>
        </Card>
      </div>
    )
  }

  const req = request
  const studentProfile = req.student?.student_profiles?.[0]
  const studentReg = req.student?.registration_number ?? studentProfile?.registration_number
  const studentProgramme = req.student?.programme ?? studentProfile?.programme

  function sendWhatsApp() {
    const message = buildWhatsAppMessage(req, passportHref)
    const url = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`
    window.open(url, '_blank')
  }

  async function saveRequest() {
    setBusy(true)
    setError(null)
    const { error } = await supabase
      .from('clearance_requests')
      .update({ priority, current_note: note || null })
      .eq('id', req.id)
    if (error) setError(error.message)
    setBusy(false)
  }

  async function complete() {
    setBusy(true)
    setError(null)
    const { error } = await supabase.rpc('complete_verification', { p_request_id: req.id })
    if (error) setError(error.message)
    else await load()
    setBusy(false)
  }

  async function updateStatus(status: string) {
    setBusy(true)
    setError(null)
    const { error } = await supabase.from('clearance_requests').update({ status }).eq('id', req.id)
    if (error) setError(error.message)
    else await load()
    setBusy(false)
  }

  return (
    <div className="space-y-4">
      <Link to="/admin/requests" className="inline-flex items-center gap-1 text-sm font-medium text-brand-600">
        <ArrowLeft className="h-4 w-4" /> Back to requests
      </Link>

      {error && <Alert kind="error">{error}</Alert>}

      <div className="grid gap-4 lg:grid-cols-3">
        {/* ── LEFT COLUMN ── */}
        <div className="space-y-4 lg:col-span-2">

          {/* Student card with passport + WhatsApp button */}
          <Card className="overflow-hidden !p-0">
            <div className="flex flex-col gap-0 sm:flex-row">

              {/* Passport photo — full height on the left */}
              {passportHref ? (
                <div className="relative shrink-0">
                  <img
                    src={passportHref}
                    alt="Passport"
                    className="h-56 w-full object-cover object-top sm:h-full sm:w-44"
                  />
                  <a
                    href={passportHref}
                    download
                    target="_blank"
                    rel="noreferrer"
                    className="absolute bottom-2 left-2 rounded-full bg-black/70 px-3 py-1 text-[10px] uppercase tracking-widest text-white backdrop-blur-sm"
                  >
                    Download
                  </a>
                </div>
              ) : (
                <div className="flex h-44 w-full shrink-0 items-center justify-center bg-slate-100 sm:h-auto sm:w-44">
                  <p className="text-xs text-slate-400">No photo</p>
                </div>
              )}

              {/* Details */}
              <div className="flex flex-1 flex-col justify-between gap-4 p-5">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-xs text-slate-400">{req.request_number}</p>
                      <h1 className="mt-0.5 text-xl font-bold text-slate-900">
                        {req.student?.full_name ?? '—'}
                      </h1>
                    </div>
                    <Badge status={req.status} />
                  </div>

                  <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                    <div>
                      <dt className="text-xs text-slate-400">Reg number</dt>
                      <dd className="font-semibold text-slate-800">{studentReg ?? '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-400">Programme</dt>
                      <dd className="font-semibold text-slate-800">{studentProgramme ?? '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-400">Phone</dt>
                      <dd className="font-semibold text-slate-800">{req.student?.phone ?? '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-400">Email</dt>
                      <dd className="truncate font-semibold text-slate-800">{req.student?.email ?? '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-400">Submitted</dt>
                      <dd className="font-semibold text-slate-800">{formatDate(req.created_at)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-400">Updated</dt>
                      <dd className="font-semibold text-slate-800">{formatDate(req.updated_at)}</dd>
                    </div>
                  </dl>
                </div>

                {/* WhatsApp button */}
                <button
                  onClick={sendWhatsApp}
                  className="flex items-center justify-center gap-2 rounded-full bg-[#25D366] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#1ebe5d] active:scale-[0.98]"
                >
                  <MessageCircle className="h-4 w-4" />
                  Send to WhatsApp
                </button>
              </div>
            </div>
          </Card>

          {/* Stages */}
          <Card>
            <SectionHeader title="Clearance stages" />
            <StageTimeline tasks={req.clearance_tasks} />
          </Card>

          {/* Evidence */}
          {evidence.length > 0 && (
            <Card>
              <SectionHeader title="Evidence" subtitle="Documents from the team and student" />
              <EvidenceList items={evidence} />
            </Card>
          )}

          {req.status === 'final_verification' && (
            <Card className="border-emerald-200 bg-emerald-50">
              <p className="text-sm text-emerald-800">All stages completed. Final verification pending.</p>
              <Button onClick={() => void complete()} loading={busy} variant="success" className="mt-3">
                Mark as completed
              </Button>
            </Card>
          )}
        </div>

        {/* ── RIGHT COLUMN ── */}
        <div className="space-y-4">

          {/* Status */}
          <Card className="space-y-3">
            <SectionHeader title="Update status" />
            <div className="flex flex-wrap gap-2">
              {(['submitted', 'in_progress', 'action_required', 'final_verification', 'cancelled'] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => void updateStatus(s)}
                  disabled={busy || req.status === s}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium capitalize transition ${
                    req.status === s
                      ? 'border-brand-500 bg-brand-50 text-brand-700'
                      : 'border-slate-200 text-slate-600 hover:border-brand-400'
                  }`}
                >
                  {s.replace(/_/g, ' ')}
                </button>
              ))}
            </div>
          </Card>

          {/* Settings */}
          <Card className="space-y-3">
            <SectionHeader title="Settings" />
            <div>
              <span className="mb-1 block text-sm font-medium text-slate-700">Priority</span>
              <div className="flex gap-2">
                {(['normal', 'high'] as const).map((p) => (
                  <button
                    key={p}
                    onClick={() => setPriority(p)}
                    className={`flex-1 rounded-xl border px-3 py-2 text-sm font-medium capitalize ${
                      priority === p ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
            <Textarea
              label="Note to student"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Visible on the student's dashboard"
            />
            <Button onClick={() => void saveRequest()} loading={busy} className="w-full">Save</Button>
          </Card>

          {/* Audit */}
          <Card>
            <SectionHeader title="Audit trail" />
            {audit.length === 0 && <p className="text-xs text-slate-400">No activity yet.</p>}
            <ul className="space-y-2.5">
              {audit.map((a) => (
                <li key={a.id} className="border-l-2 border-brand-100 pl-3">
                  <p className="text-xs font-medium capitalize text-slate-700">{a.action.replace(/_/g, ' ')}</p>
                  <p className="text-[10px] text-slate-400">{formatDateTime(a.created_at)}</p>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  )
}
