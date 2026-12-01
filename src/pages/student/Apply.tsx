import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CheckCircle2, Smartphone } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../context/ToastContext'
import { Alert, Badge, Button, Card, Input, Select } from '../../components/ui'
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
  const { schools, programmes } = useSchools()

  const [loading, setLoading] = useState(true)
  const [activeRequest, setActiveRequest] = useState<ActiveRequest | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [submittedNumber, setSubmittedNumber] = useState<string | null>(null)

  const [regNumber, setRegNumber] = useState('')
  const [schoolId, setSchoolId] = useState('')
  const [programmeId, setProgrammeId] = useState('')
  const [gradYear, setGradYear] = useState(String(new Date().getFullYear()))

  const [passportFile, setPassportFile] = useState<File | null>(null)
  const [passportUrl, setPassportUrl] = useState<string | null>(null)
  const [passportPreview, setPassportPreview] = useState<string | null>(null)
  const [uploadingPassport, setUploadingPassport] = useState(false)

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    return () => {
      if (passportPreview) URL.revokeObjectURL(passportPreview)
    }
  }, [passportPreview])

  useEffect(() => {
    let mounted = true

    async function load() {
      setLoading(true)

      if (!profile) {
        if (mounted) setLoading(false)
        return
      }

      const { data: sp } = await supabase
        .from('student_profiles')
        .select('*')
        .eq('user_id', profile.id)
        .maybeSingle()

      if (!mounted) return
      if (sp) {
        if (sp.registration_number) setRegNumber(sp.registration_number)
        if (sp.school_id) setSchoolId(sp.school_id)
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

      if (data) {
        setActiveRequest({ id: data.id, number: data.request_number, status: data.status })
      }

      if (mounted) setLoading(false)
    }

    void load()
    return () => { mounted = false }
  }, [profile?.id])

  async function uploadPassport(file: File): Promise<string | null> {
    if (!profile) return null
    if (!file.type.startsWith('image/')) {
      setError('Passport photo must be an image (JPG/PNG).')
      return null
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Image too large. Max 5MB.')
      return null
    }

    setUploadingPassport(true)
    const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
    const path = `${profile.id}/passport-${Date.now()}-${safe}`
    const { error: uploadError } = await supabase.storage
      .from('student-documents')
      .upload(path, file, { contentType: file.type, upsert: true })

    if (uploadError) {
      setError(`Upload failed: ${uploadError.message}`)
      setUploadingPassport(false)
      return null
    }

    const { data } = supabase.storage.from('student-documents').getPublicUrl(path)
    setPassportUrl(data.publicUrl)
    setUploadingPassport(false)
    return data.publicUrl
  }

  async function handlePassport(file: File) {
    setError(null)
    setPassportFile(file)
    setPassportPreview(URL.createObjectURL(file))
    const url = await uploadPassport(file)
    if (!url) {
      setPassportFile(null)
      setPassportPreview(null)
    }
  }

  async function submitForm(event: React.FormEvent) {
    event.preventDefault()
    setError(null)

    let url = passportUrl
    if (!url && passportFile) {
      url = await uploadPassport(passportFile)
    }
    if (!url) {
      setError('Passport size photo is required.')
      return
    }

    const year = Number.parseInt(gradYear, 10)
    if (!Number.isInteger(year)) {
      setError('Enter a valid graduation year.')
      return
    }

    setSubmitting(true)
    const { data, error: rpcError } = await supabase.rpc('apply_clearance', {
      p_registration_number: regNumber.trim(),
      p_programme_id: programmeId || null,
      p_school_id: schoolId || null,
      p_graduation_year: year,
      p_passport_photo_url: url,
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

  return (
    <div className="mx-auto max-w-md">
      <Card>
        {error && (
          <div className="mt-3">
            <Alert kind="error">{error}</Alert>
          </div>
        )}

        <h2 className="text-lg font-medium text-brand-900">Clearance application</h2>
        <p className="mt-1 text-sm text-slate-500">
          Fill in your details and submit. We will contact you via SMS as your clearance progresses.
        </p>

        <form onSubmit={submitForm} className="mt-4 space-y-4">
          <Input
            label="Registration number"
            value={regNumber}
            onChange={(e) => setRegNumber(e.target.value)}
            placeholder="e.g. ARU/0001/2022"
            required
          />

          <Select
            label="School"
            value={schoolId}
            onChange={(e) => {
              setSchoolId(e.target.value)
              setProgrammeId('')
            }}
            required
          >
            <option value="">Select your school…</option>
            {schools.map((school) => (
              <option key={school.id} value={school.id}>
                {school.name}
              </option>
            ))}
          </Select>

          <Select
            label="Programme"
            value={programmeId}
            onChange={(e) => setProgrammeId(e.target.value)}
            required
          >
            <option value="">Select your programme…</option>
            {programmes
              .filter((programme) => programme.school_id === schoolId)
              .map((programme) => (
                <option key={programme.id} value={programme.id}>
                  {programme.name}
                </option>
              ))}
          </Select>

          <Input
            label="Graduation year"
            type="number"
            value={gradYear}
            onChange={(e) => setGradYear(e.target.value)}
            min={2000}
            max={2100}
            required
          />

          <div>
            <span className="mb-1.5 block text-sm font-normal text-brand-800">Passport size photo *</span>
            {passportPreview ? (
              <div className="flex items-center gap-4 rounded border border-emerald-200 bg-emerald-50 p-3">
                <img src={passportPreview} alt="Passport preview" className="h-16 w-16 rounded object-cover" />
                <div className="flex-1">
                  <p className="text-sm font-medium text-emerald-700">
                    {uploadingPassport ? 'Uploading…' : 'Photo uploaded'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setPassportUrl(null)
                      setPassportFile(null)
                      setPassportPreview(null)
                    }}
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

          <Button type="submit" loading={submitting || uploadingPassport} className="w-full">
            Submit application
          </Button>
        </form>
      </Card>
    </div>
  )
}
