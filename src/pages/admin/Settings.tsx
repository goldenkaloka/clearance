import { useEffect, useState } from 'react'
import { Phone } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { Card, Button, Input, PageHeader, Alert, Spinner } from '../../components/ui'

export default function AdminSettings() {
  const [contactPhone, setContactPhone] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)

  useEffect(() => {
    supabase.rpc('get_contact_phone').then(({ data }) => {
      setContactPhone(String(data ?? ''))
      setLoading(false)
    })
  }, [])

  if (loading) return <Spinner />

  async function savePhone() {
    setSaving(true)
    setMsg(null)
    if (!contactPhone.trim()) {
      setMsg({ kind: 'error', text: 'Enter a contact phone number.' })
      setSaving(false)
      return
    }
    const { error } = await supabase.rpc('set_contact_phone', { p_phone: contactPhone.trim() })
    setSaving(false)
    if (error) setMsg({ kind: 'error', text: error.message })
    else setMsg({ kind: 'success', text: 'Contact phone updated.' })
  }

  return (
    <div>
      <PageHeader title="Settings" subtitle="Configure the service" />

      {msg && (
        <div className="mb-4 max-w-xl">
          <Alert kind={msg.kind}>{msg.text}</Alert>
        </div>
      )}

      <Card className="max-w-xl">
        <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
          <Phone className="h-6 w-6" />
        </div>
        <h3 className="text-base font-bold text-slate-900">Contact phone</h3>
        <p className="mt-1 text-sm text-slate-500">
          Phone number used for SMS notifications to admin when a student submits a clearance request.
        </p>
        <div className="mt-4">
          <Input
            label="Phone number"
            type="tel"
            value={contactPhone}
            onChange={(e) => setContactPhone(e.target.value)}
            placeholder="+255 616622485"
          />
        </div>
        <Button onClick={() => void savePhone()} loading={saving} className="mt-4">
          Save phone
        </Button>
      </Card>

      <Card className="mt-4 max-w-xl bg-slate-50">
        <p className="text-sm text-slate-600">
          SMS provider configuration is managed through Supabase project secrets and the edge functions.
        </p>
      </Card>
    </div>
  )
}
