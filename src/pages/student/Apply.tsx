import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CheckCircle2, Smartphone, UploadCloud, FileText } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../context/ToastContext'
import { Alert, Badge, Button, Card, Input, Select } from '../../components/ui'
import { PaymentInstructions } from '../../components/PaymentInstructions'
import { formatTzs, LIBRARY_FEE_TZS } from '../../lib/payments'
import { friendlyDbError } from '../../lib/utils'
import { useSchools } from '../../hooks/useSchools'

interface RequestRef {
  id: string
  number: string
}

interface ActiveRequest extends RequestRef {
  status: string
}

export default function StudentApply() {
  const { profile, refreshProfile } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const { schools, programmes, departments } = useSchools()

  const [loading, setLoading] = useState(true)
  const [activeRequest, setActiveRequest] = useState<ActiveRequest | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [submittedNumber, setSubmittedNumber] = useState<string | null>(null)

  // form fields
  const [regNumber, setRegNumber] = useState('')
  const [schoolId, setSchoolId] = useState('')
  const [departmentId, setDepartmentId] = useState('')
  const [programmeId, setProgrammeId] = useState('')
  const [gradYear, setGradYear] = useState(String(new Date().getFullYear()))

  // passport photo
  const [passportFile, setPassportFile] = useState<File | null>(null)
  const [passportUrl, setPassportUrl] = useState<string | null>(null)
  const [passportPreview, setPassportPreview] = useState<string | null>(null)
  const [uploadingPassport, setUploadingPassport] = useState(false)

  // library receipt
  const [receiptFile, setReceiptFile] = useState<File | null>(null)
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null)
  const [uploadingReceipt, setUploadingReceipt] = useState(false)

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // cleanup object URLs
  useEffect(() => {
    return () => {
      if (passportPreview) URL.revokeObjectURL(passportPreview)
    }
  }, [passportPreview])

  // load existing student profile + check for active request
  useEffect(() => {
    let mounted = true

    async function load() {
      setLoading(true)
      if (!profile) { if (mounted) setLoading(false); return }

      const { data: sp } = await supabase
        .from('student_profiles')
        .select('*')
        .eq('user_id', profile.id)
        .maybeSingle()

      if (!mounted) return
      if (sp) {
        if (sp.registration_number) setRegNumber(sp.registration_number)
        if (sp.school_id) setSchoolId(sp.school_id)
        if (sp.department_id) setDepartmentId(sp.department_id)
        if (sp.programme_id) setProgrammeId(sp.programme_id)
        if (sp.graduation_year) setGradYear(String(sp.graduation_year))
      }

      const { data, error: requestError } = await supabase
        .from('clearance_requests')
        .select('id, status, request_number')
        .eq('student_user_id', profile.id)
        .neq('status', 'completed')
        .neq('status', 'cancelled')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (!mounted) return
      if (requestError) {
        setError(friendlyDbError(requestError, 'Could not check your clearance request.'))
        setLoading(false)
        return
      }
      if (data) setActiveRequest({ id: data.id, number: data.request_number, status: data.status })
      if (mounted) setLoading(false)
    }

    void load()
    return () => { mounted = false }
  }, [profile?.id])

  // ── upload helpers ───────────────────────────────────────────────

  async function uploadPassport(file: File): Promise<string | null> {
    if (!profile) return null
    if (!file.type.startsWith('image/')) {
      setError('Passport photo must be an image (JPG/PNG).')
      return null
    }
    if (file.size > 5 * 1024 * 1024) { setError('Image too large. Max 5MB.'); return null }

    setUploadingPassport(true)
    const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
    const path = `${profile.id}/passport-${Date.now()}-${safe}`
    const { error: uploadError } = await supabase.storage
      .from('student-documents')
      .upload(path, file, { contentType: file.type, upsert: true })

    if (uploadError) {
      setError(`Passport upload failed: ${uploadError.message}`)
      setUploadingPassport(false)
      return null
    }
    const { data } = supabase.storage.from('student-documents').getPublicUrl(path)
    setPassportUrl(data.publicUrl)
    setUploadingPassport(false)
    return data.publicUrl
  }

  async function uploadReceipt(file: File): Promise<string | null> {
    if (!profile) return null

    const allowed = ['image/jpeg', 'image/png', 'application/pdf']
    if (!allowed.includes(file.type)) {
      setError('Receipt must be JPG, PNG, or PDF.')
      return null
    }
    if (file.size > 8 * 1024 * 1024) { setError('Receipt file too large. Max 8MB.'); return null }

    setUploadingReceipt(true)
    const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
    const path = `${profile.id}/library-receipt-${Date.now()}-${safe}`
    const { error: uploadError } = await supabase.storage
      .from('student-documents')
      .upload(path, file, { contentType: file.type, upsert: true })

    if (uploadError) {
      setError(`Receipt upload failed: ${uploadError.message}`)
      setUploadingReceipt(false)
      return null
    }
    const { data } = supabase.storage.from('student-documents').getPublicUrl(path)
    setReceiptUrl(data.publicUrl)
    setUploadingReceipt(false)
    return data.publicUrl
  }

  async function handlePassport(file: File) {
    setError(null)
    setPassportFile(file)
    setPassportPreview(URL.createObjectURL(file))
    const url = await uploadPassport(file)
    if (!url) { setPassportFile(null); setPassportPreview(null) }
  }

  async function handleReceipt(file: File) {
    setError(null)
    setReceiptFile(file)
    await uploadReceipt(file)
  }

  // ── submit ───────────────────────────────────────────────────────

  async function submitForm(event: React.FormEvent) {
    event.preventDefault()
    setError(null)

    // validate passport
    let pUrl = passportUrl
    if (!pUrl && passportFile) pUrl = await uploadPassport(passportFile)
    if (!pUrl) { setError('Passport size photo is required.'); return }

    // attach the receipt if one was chosen — it is optional at submission
    let rUrl = receiptUrl
    if (!rUrl && receiptFile) rUrl = await uploadReceipt(receiptFile)

    const year = Number.parseInt(gradYear, 10)
    if (!Number.isInteger(year)) { setError('Enter a valid graduation year.'); return }

    setSubmitting(true)
    const { data, error: rpcError } = await supabase.rpc('apply_clearance', {
      p_registration_number:  regNumber.trim(),
      p_programme_id:         programmeId || null,
      p_school_id:            schoolId || null,
      p_department_id:        departmentId || null,
      p_graduation_year:      year,
      p_passport_photo_url:   pUrl,
      p_library_receipt_url:  rUrl,
    })
    setSubmitting(false)

    if (rpcError || !data) {
      const message = rpcError
        ? friendlyDbError(rpcError, 'Could not create clearance request.')
        : 'Could not create clearance request.'
      setError(message)
      toast.error(message)
      return
    }

    const created = data as { id: string; request_number: string }
    setSubmittedNumber(created.request_number)
    setSubmitted(true)
    await refreshProfile()
  }

  // ── render states ────────────────────────────────────────────────

  if (loading) {
    return <Card className="mx-auto max-w-md text-center text-sm text-brand-500">Loading…</Card>
  }

  if (activeRequest) {
    return (
      <div className="mx-auto max-w-md">
        <Card className="text-center">
          <CheckCircle2 className="mx-auto mb-2 h-10 w-10 text-emerald-500" />
          <h2 className="text-lg font-bold text-slate-900">You already have a clearance request</h2>
          <p className="mt-1 text-sm text-slate-500">Track its progress from your dashboard.</p>
          <p className="mt-3 flex items-center justify-center gap-2 text-sm">
            <span className="font-mono font-semibold text-slate-700">{activeRequest.number}</span>
            <Badge status={activeRequest.status} />
          </p>
          <Button className="mt-4 w-full" onClick={() => navigate('/student')}>
            Go to dashboard
          </Button>
        </Card>
      </div>
    )
  }

  if (submitted) {
    return (
      <div className="mx-auto max-w-md">
        <Card className="text-center">
          <CheckCircle2 className="mx-auto mb-2 h-10 w-10 text-emerald-500" />
          <h2 className="text-lg font-bold text-emerald-900">Application submitted</h2>
          <p className="mt-1 text-sm text-emerald-700">
            Request <span className="font-mono font-semibold">{submittedNumber}</span> has been received.
          </p>
          <p className="mt-2 text-sm text-slate-500">
            We will send you an SMS update as your clearance progresses.
          </p>
          <Button className="mt-4 w-full" onClick={() => navigate('/student')}>
            Go to dashboard
          </Button>
        </Card>
      </div>
    )
  }

  // ── main form ────────────────────────────────────────────────────

  const isUploading = uploadingPassport || uploadingReceipt

  return (
    <div className="mx-auto max-w-md">
      <Card>
        <h2 className="text-lg font-medium text-brand-900">Clearance application</h2>
        <p className="mt-1 text-sm text-slate-500">
          Jaza details zako na attach nyaraka zinazohitajika.
        </p>

        {error && (
          <div className="mt-3">
            <Alert kind="error">{error}</Alert>
          </div>
        )}

        <form onSubmit={submitForm} className="mt-4 space-y-4">

          {/* Registration number */}
          <Input
            label="Registration number"
            value={regNumber}
            onChange={(e) => setRegNumber(e.target.value)}
            placeholder="e.g. ARU/0001/2022"
            required
          />

          {/* School */}
          <Select
            label="School"
            value={schoolId}
            onChange={(e) => { 
              setSchoolId(e.target.value)
              setDepartmentId('')
              setProgrammeId('') 
            }}
            required
          >
            <option value="">Select your school…</option>
            {schools.map((school) => (
              <option key={school.id} value={school.id}>{school.name}</option>
            ))}
          </Select>

          {/* Department */}
          {schoolId && (
            <Select
              label="Department"
              value={departmentId}
              onChange={(e) => { 
                setDepartmentId(e.target.value)
                // Don't clear programme - let them keep it if already selected
              }}
              required
            >
              <option value="">Select your department…</option>
              {departments
                .filter((d) => d.school_id === schoolId)
                .map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
            </Select>
          )}

          {/* Programme */}
          {schoolId && (
            <Select
              label="Programme"
              value={programmeId}
              onChange={(e) => {
                const selectedProgrammeId = e.target.value
                setProgrammeId(selectedProgrammeId)
                
                // Auto-populate department from programme
                if (selectedProgrammeId) {
                  const selectedProgramme = programmes.find((p) => p.id === selectedProgrammeId)
                  if (selectedProgramme?.department_id) {
                    setDepartmentId(selectedProgramme.department_id)
                  }
                }
              }}
              required
            >
              <option value="">Select your programme…</option>
              {programmes
                .filter((p) => p.school_id === schoolId && (!departmentId || p.department_id === departmentId))
                .map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
            </Select>
          )}

          {/* Graduation year */}
          <Input
            label="Graduation year"
            type="number"
            value={gradYear}
            onChange={(e) => setGradYear(e.target.value)}
            min={2000}
            max={2100}
            required
          />

          {/* ── Passport photo ── */}
          <div>
            <span className="mb-1.5 block text-sm font-normal text-brand-800">
              Passport size photo <span className="text-rose-500">*</span>
            </span>
            {passportPreview ? (
              <div className="flex items-center gap-4 rounded border border-emerald-200 bg-emerald-50 p-3">
                <img
                  src={passportPreview}
                  alt="Passport preview"
                  className="h-16 w-16 rounded object-cover"
                />
                <div className="flex-1">
                  <p className="text-sm font-medium text-emerald-700">
                    {uploadingPassport ? 'Uploading…' : 'Photo uploaded ✓'}
                  </p>
                  <button
                    type="button"
                    onClick={() => { setPassportUrl(null); setPassportFile(null); setPassportPreview(null) }}
                    className="text-xs text-brand-600 underline"
                  >
                    Change
                  </button>
                </div>
              </div>
            ) : (
              <label className="flex cursor-pointer items-center gap-3 rounded border border-brand-200 bg-white px-3 py-3 text-sm hover:border-brand-900">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-50 text-brand-600">
                  <Smartphone className="h-4 w-4" />
                </span>
                <span className="flex-1 truncate text-slate-600">
                  {passportFile ? passportFile.name : 'Choose JPG/PNG, max 5MB'}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) void handlePassport(file)
                    e.target.value = ''
                  }}
                />
              </label>
            )}
          </div>

          {/* ── Library receipt ── */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-sm font-normal text-brand-800">
                Library clearance receipt <span className="text-xs text-brand-400">(optional)</span>
              </span>
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                {formatTzs(LIBRARY_FEE_TZS)}
              </span>
            </div>
            <p className="mb-2 text-xs text-slate-500">
              Lipa {formatTzs(LIBRARY_FEE_TZS)} kwenye library halafu piga picha au scan ya receipt yako. Unaweza pia
              ku-upload baadaye kwenye dashboard yako.
            </p>

            <PaymentInstructions className="mb-3" />

            {receiptUrl ? (
              <div className="flex items-center gap-3 rounded border border-emerald-200 bg-emerald-50 p-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                  <FileText className="h-5 w-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-emerald-700">
                    {uploadingReceipt ? 'Uploading…' : 'Receipt uploaded ✓'}
                  </p>
                  <p className="truncate text-xs text-emerald-600">{receiptFile?.name}</p>
                </div>
                <button
                  type="button"
                  onClick={() => { setReceiptUrl(null); setReceiptFile(null) }}
                  className="text-xs text-brand-600 underline"
                >
                  Change
                </button>
              </div>
            ) : (
              <label className={`flex cursor-pointer items-center gap-3 rounded border px-3 py-3 text-sm transition ${uploadingReceipt ? 'border-brand-200 bg-brand-50' : 'border-brand-200 bg-white hover:border-brand-900'}`}>
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-50 text-brand-600">
                  <UploadCloud className={`h-4 w-4 ${uploadingReceipt ? 'animate-pulse' : ''}`} />
                </span>
                <span className="flex-1 truncate text-slate-600">
                  {uploadingReceipt
                    ? 'Uploading…'
                    : receiptFile
                      ? receiptFile.name
                      : 'Piga picha au choose PDF/JPG, max 8MB'}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) void handleReceipt(file)
                    e.target.value = ''
                  }}
                />
              </label>
            )}
          </div>

          {/* Submit */}
          <Button
            type="submit"
            loading={submitting || isUploading}
            className="w-full"
          >
            {isUploading ? 'Uploading files…' : 'Submit application'}
          </Button>

        </form>
      </Card>
    </div>
  )
}
