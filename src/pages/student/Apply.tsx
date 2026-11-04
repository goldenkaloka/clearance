import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, ListChecks, Loader2, Smartphone, Wallet } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import { useToast, extractFunctionsError } from '../../context/ToastContext'
import { Alert, Badge, Button, Card, Input, Select, SectionHeader, Spinner } from '../../components/ui'
import {
  formatTZS,
  normalizeTzPhone,
  isValidTzPhone,
  friendlyDbError,
  friendlyPaymentError,
  clearanceFeeBreakdown,
} from '../../lib/utils'
import { useSchools } from '../../hooks/useSchools'

interface RequestRef {
  id: string
  number: string
}

interface ActiveRequest extends RequestRef {
  status: string
}

interface InitiatePaymentResult {
  success: boolean
  paymentId?: string
  transaction_reference?: string
  amount?: number
  message?: string
  error?: string
}

type PayState = 'ready' | 'waiting' | 'failed'

export default function StudentApply() {
  const { profile, refreshProfile } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const { schools, programmes } = useSchools()

  const [loading, setLoading] = useState(true)
  const [fee, setFee] = useState<number | null>(null)
  const [activeRequest, setActiveRequest] = useState<ActiveRequest | null>(null)

  const [regNumber, setRegNumber] = useState('')
  const [schoolId, setSchoolId] = useState('')
  const [programmeId, setProgrammeId] = useState('')
  const [gradYear, setGradYear] = useState(String(new Date().getFullYear()))
  const [payPhone, setPayPhone] = useState('')

  const [passportFile, setPassportFile] = useState<File | null>(null)
  const [passportUrl, setPassportUrl] = useState<string | null>(null)
  const [passportPreview, setPassportPreview] = useState<string | null>(null)
  const [uploadingPassport, setUploadingPassport] = useState(false)

  const [request, setRequest] = useState<RequestRef | null>(null)
  const [paid, setPaid] = useState(false)
  const [payState, setPayState] = useState<PayState>('ready')
  const [attempt, setAttempt] = useState(0)
  const [paying, setPaying] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  useEffect(() => {
    const savedPhone = profile?.phone
    if (savedPhone) setPayPhone((current) => current || savedPhone)
  }, [profile?.phone])

  useEffect(() => {
    return () => {
      if (passportPreview) URL.revokeObjectURL(passportPreview)
    }
  }, [passportPreview])

  /*
   * Load the fee, the student's academic details and the latest unfinished
   * request. A request in payment_pending resumes at the pay step, but only a
   * payment the gateway actually referenced is allowed to look in-flight —
   * placeholder pending rows created with the request are ignored.
   */
  useEffect(() => {
    let mounted = true

    async function load() {
      setLoading(true)

      const feeResult = await supabase.rpc('get_service_fee')
      if (!mounted) return
      if (feeResult.error) {
        console.error('Failed to load service fee:', feeResult.error)
      } else if (feeResult.data != null) {
        setFee(Number(feeResult.data))
      }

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
        console.error('Failed to check existing request:', requestError)
        setError(friendlyDbError(requestError, 'Could not check your clearance request.'))
        setLoading(false)
        return
      }

      if (!data) {
        setLoading(false)
        return
      }

      if (data.status !== 'payment_pending') {
        setActiveRequest({ id: data.id, number: data.request_number, status: data.status })
        setLoading(false)
        return
      }

      setRequest({ id: data.id, number: data.request_number })

      const { data: payment, error: paymentError } = await supabase
        .from('payments')
        .select('status')
        .eq('request_id', data.id)
        .eq('kind', 'service_fee')
        .not('transaction_reference', 'is', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (!mounted) return

      if (paymentError) {
        console.error('Failed to check payment:', paymentError)
      } else if (payment?.status === 'paid') {
        setPaid(true)
      } else if (payment?.status === 'pending' || payment?.status === 'processing') {
        setPayState('waiting')
      } else if (payment?.status === 'failed' || payment?.status === 'cancelled' || payment?.status === 'expired') {
        setPayState('failed')
      }

      setLoading(false)
    }

    void load()

    return () => {
      mounted = false
    }
  }, [profile?.id])

  /*
   * Watch the payment only after a real prompt has been sent. Reconciliation
   * with the provider runs when the row is stuck on processing, because the
   * webhook is not always delivered.
   */
  useEffect(() => {
    const requestId = request?.id
    if (!requestId || payState !== 'waiting') return

    let active = true
    let polls = 0

    async function check() {
      const { data, error: pollError } = await supabase
        .from('payments')
        .select('id, status')
        .eq('request_id', requestId)
        .eq('kind', 'service_fee')
        .not('transaction_reference', 'is', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (!active || pollError || !data) return

      if (data.status === 'paid') {
        setPaid(true)
        setPayState('ready')
        return
      }
      if (data.status === 'failed' || data.status === 'cancelled' || data.status === 'expired') {
        setPayState('failed')
        setInfo(null)
        setError(null)
        return
      }
      if (data.status !== 'processing') return

      const { data: sync } = await supabase.functions.invoke<{ status?: string }>('payment-status', {
        body: { payment_id: data.id },
      })
      if (!active) return
      if (sync?.status === 'paid') {
        setPaid(true)
        setPayState('ready')
      } else if (sync?.status === 'failed') {
        setPayState('failed')
        setInfo(null)
        setError(null)
      }
    }

    void check()

    const timer = window.setInterval(() => {
      polls += 1
      if (polls >= 40) {
        window.clearInterval(timer)
        if (active) {
          setPayState('failed')
          setInfo(null)
          setError(null)
        }
        return
      }
      void check()
    }, 3000)

    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [request?.id, payState, attempt])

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
    setInfo(null)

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
    setRequest({ id: created.id, number: created.request_number })
    setPaid(false)
    setPayState('ready')
    setInfo(null)
    await refreshProfile()
  }

  async function pay() {
    if (!request) {
      setError('No clearance request is available for payment.')
      return
    }

    const rawPhone = payPhone.trim()
    if (!rawPhone) {
      setError('Enter the phone number that should receive the payment prompt.')
      return
    }

    const phone = normalizeTzPhone(rawPhone)
    if (!isValidTzPhone(phone)) {
      setError('Enter a valid Tanzania mobile number, for example 0712 345 678.')
      return
    }

    setError(null)
    setInfo(`Sending a payment prompt to ${rawPhone}…`)
    setPaying(true)

    const stillWaiting = payState === 'waiting'

    try {
      const { data, error: invokeError } = await supabase.functions.invoke<InitiatePaymentResult>(
        'initiate-payment',
        { body: { request_id: request.id, phone } },
      )

      if (invokeError) {
        const extracted = await extractFunctionsError(invokeError)
        const message = friendlyPaymentError(extracted ?? data?.error, 'Payment could not be started. Try again.')
        if (!stillWaiting) setPayState('failed')
        setInfo(null)
        setError(message)
        return
      }

      if (!data?.success) {
        const message = friendlyPaymentError(data?.error, 'Payment could not be started.')
        if (!stillWaiting) setPayState('failed')
        setInfo(null)
        setError(message)
        return
      }

      setPayState('waiting')
      setAttempt((n) => n + 1)
      setInfo(data.message ?? 'Payment prompt sent. Approve it on your phone with your mobile-money PIN.')
    } catch (err) {
      const message = friendlyPaymentError(err instanceof Error ? err.message : '', 'Payment could not be started.')
      if (!stillWaiting) setPayState('failed')
      setInfo(null)
      setError(message)
    } finally {
      setPaying(false)
    }
  }

  if (loading) return <Spinner />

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

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Card className="!p-4">
        <div className="flex items-center justify-center gap-3 text-sm font-semibold">
          <Step index={1} label="Details" done={Boolean(request)} active={!request} />
          <span className={`h-0.5 w-8 rounded ${request ? 'bg-emerald-500' : 'bg-slate-200'}`} />
          <Step index={2} label="Payment" done={paid} active={Boolean(request) && !paid} />
        </div>
      </Card>

      {!request ? (
        <Card>
          <Alert kind="info">
            This is a <b>private assistance service</b>. We are not affiliated with Ardhi University, and final
            clearance approval rests with the university offices.
          </Alert>

          {error && (
            <div className="mt-3">
              <Alert kind="error">{error}</Alert>
            </div>
          )}

          <div className="mt-4">
            <SectionHeader
              title="Student details"
              subtitle="We need these to identify you with the university offices"
            />
          </div>

          <form onSubmit={submitForm} className="space-y-4">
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

            <Button type="submit" loading={submitting || uploadingPassport} variant="accent" className="w-full sm:w-auto">
              Continue to payment{fee ? ` — ${formatTZS(fee)}` : ''}
            </Button>
          </form>
        </Card>
      ) : paid ? (
        <Card className="text-center">
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500">
            <CheckCircle2 className="h-8 w-8 text-white" />
          </span>
          <h2 className="mt-3 text-lg font-bold text-emerald-900">Payment received</h2>
          <p className="mt-1 text-sm text-emerald-700">
            Your clearance request <span className="font-mono font-semibold">{request.number}</span> is being
            activated.
          </p>
          <Button className="mt-4 w-full sm:w-auto" onClick={() => navigate('/student')}>
            Go to dashboard
          </Button>
        </Card>
      ) : (
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <SectionHeader
              title="Mobile money payment"
              subtitle={fee ? `Pay ${formatTZS(fee)} via mobile money` : 'Mobile money payment'}
            />
            <PayPill state={payState} />
          </div>

          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl bg-brand-50 px-4 py-2.5 text-sm">
            <span className="text-brand-500">Your request</span>
            <span className="font-mono font-bold text-brand-900">{request.number}</span>
          </div>

          <div className="mb-4 rounded-xl bg-brand-50 px-4 py-3 text-sm">
            <div className="mb-2 flex items-center gap-2 font-medium text-brand-700">
              <Wallet className="h-4 w-4" /> Fee breakdown
            </div>
            <dl className="space-y-1.5">
              {fee !== null &&
                clearanceFeeBreakdown(fee).map((line) => (
                  <div key={line.label} className="flex items-center justify-between gap-3">
                    <dt className="text-slate-600">{line.label}</dt>
                    <dd className="font-semibold text-slate-900">{formatTZS(line.amount)}</dd>
                  </div>
                ))}
            </dl>
            <div className="mt-2 flex items-center justify-between gap-3 border-t border-brand-100 pt-2">
              <span className="font-semibold text-brand-700">Total</span>
              <span className="text-lg font-extrabold text-brand-900">{fee !== null ? formatTZS(fee) : '…'}</span>
            </div>
          </div>

          <div className="mb-4 overflow-hidden rounded-xl border border-brand-100">
            <div className="flex items-center gap-2 border-b border-brand-100 bg-brand-50 px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-brand-500">
              <ListChecks className="h-4 w-4" /> Before you pay
            </div>
            <ul className="space-y-2.5 px-4 py-3 text-sm leading-relaxed text-slate-600">
              <li className="flex items-start gap-2 rounded-lg bg-rose-50 px-2.5 py-2 text-rose-800">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                <span>
                  <b>M-Pesa is not available.</b>
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Wallet className="mt-0.5 h-4 w-4 shrink-0 text-brand-400" />
                <span>
                  Make sure the balance is at least{' '}
                  <b className="text-yellow-800">{formatTZS((fee ?? 0) + 1500)}</b> to cover network charges.
                </span>
              </li>
            </ul>
          </div>

          {error && (
            <div className="mb-4">
              <Alert kind="error">{error}</Alert>
            </div>
          )}

          {!error && info && (
            <div className="mb-4">
              <Alert kind={payState === 'failed' ? 'warning' : 'info'}>{info}</Alert>
            </div>
          )}

          {payState === 'waiting' && (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-brand-200 bg-white px-3.5 py-3 text-sm text-brand-800">
              <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-gold-600" />
              <p>Confirm the prompt on your phone — this page updates automatically once it is approved.</p>
            </div>
          )}

          {payState === 'failed' && !error && !info && (
            <div className="mb-4">
              <Alert kind="warning">
                The last payment was not confirmed. You can send a new prompt with the same or a different number.
              </Alert>
            </div>
          )}

          <div className="space-y-4">
            <Input
              label="Pay with phone number"
              type="tel"
              value={payPhone}
              onChange={(e) => setPayPhone(e.target.value)}
              placeholder="07XX XXX XXX"
              hint="Enter the number that should receive the USSD prompt."
              required
            />

            <Button onClick={() => void pay()} loading={paying} variant="success" className="w-full sm:w-auto">
              {payState === 'waiting' ? 'Send payment prompt again' : fee !== null ? `Pay ${formatTZS(fee)}` : 'Pay service fee'}
            </Button>

            <p className="text-xs text-slate-400">
              You will receive a mobile-money prompt on the number above. Approve it with your mobile-money PIN.
            </p>
          </div>
        </Card>
      )}
    </div>
  )
}

function Step({ index, label, done, active }: { index: number; label: string; done: boolean; active: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <span
        className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
          done ? 'bg-emerald-500 text-white' : active ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-400'
        }`}
      >
        {done ? <CheckCircle2 className="h-4 w-4" /> : index}
      </span>
      <span className={active || done ? 'text-slate-900' : 'text-slate-400'}>{label}</span>
    </span>
  )
}

function PayPill({ state }: { state: PayState }) {
  if (state === 'waiting') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
        <span className="h-2 w-2 rounded-full bg-amber-500" /> Waiting for confirmation
      </span>
    )
  }
  if (state === 'failed') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-3 py-1 text-xs font-semibold text-rose-700">
        <AlertTriangle className="h-3.5 w-3.5" /> Not confirmed
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-500">
      Ready to pay
    </span>
  )
}
