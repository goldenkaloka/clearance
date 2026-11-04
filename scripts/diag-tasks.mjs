import { createClient } from '@supabase/supabase-js'

const URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
const ANON = process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY
const PASSWORD = process.env.E2E_PASSWORD

if (!URL || !ANON || !PASSWORD) {
  console.error('Set SUPABASE_URL, SUPABASE_ANON_KEY and E2E_PASSWORD (or run with --env-file=.env plus E2E_PASSWORD).')
  process.exit(1)
}
const c = createClient(URL, ANON)
const { data, error } = await c.auth.signInWithPassword({ email: 'admin@clearance.local', password: PASSWORD })
if (error || !data.session) {
  console.error('Login failed:', error?.message ?? 'no session')
  process.exit(1)
}
const admin = createClient(URL, ANON, { global: { headers: { Authorization: `Bearer ${data.session.access_token}` } } })

const unfixed = await admin.from('profiles').select('*, requests:clearance_requests(id, request_number, status)').eq('role', 'student').order('created_at', { ascending: false })
console.log('UNFIXED:', unfixed.error ? `ERR ${unfixed.error.message}` : `${unfixed.data?.length} rows`)
const fixed = await admin.from('profiles').select('*, requests:clearance_requests!clearance_requests_student_user_id_fkey(id, request_number, status)').eq('role', 'student').order('created_at', { ascending: false })
console.log('FIXED:', fixed.error ? `ERR ${fixed.error.message}` : `${fixed.data?.length} rows`, fixed.data?.map((s) => s.full_name).join(', '))