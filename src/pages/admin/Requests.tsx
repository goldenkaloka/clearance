import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { Card, Badge, Input, PageHeader, EmptyState, Spinner, Select, Alert } from '../../components/ui'
import { formatDateTime, requestStatusLabel, friendlyDbError } from '../../lib/utils'
import type { School } from '../../lib/types'

const STATUSES = [
  'all',
  'submitted',
  'in_progress',
  'action_required',
  'final_verification',
  'completed',
  'cancelled',
]

interface RequestRow {
  id: string
  request_number: string
  status: string
  created_at: string
  student_user_id: string
  student: { full_name: string | null } | { full_name: string | null }[] | null
}

function studentName(r: RequestRow): string {
  if (!r.student) return 'Student'
  if (Array.isArray(r.student)) return r.student[0]?.full_name ?? 'Student'
  return r.student.full_name ?? 'Student'
}

export default function ClearanceRequests() {
  const [requests, setRequests] = useState<RequestRow[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [schoolFilter, setSchoolFilter] = useState('all')
  const [schools, setSchools] = useState<School[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    supabase
      .from('schools')
      .select('*')
      .order('order')
      .then(({ data }) => setSchools((data ?? []) as School[]))
  }, [])

  useEffect(() => {
    // Fetch requests + student name + student_profiles school_id directly
    // by joining via student_user_id on the client side using two queries
    let q = supabase
      .from('clearance_requests')
      .select('id, request_number, status, created_at, student_user_id, student:profiles!clearance_requests_student_user_id_fkey(full_name)')
      .order('created_at', { ascending: false })

    if (statusFilter !== 'all') q = q.eq('status', statusFilter)

    q.then(async ({ data, error: queryError }) => {
      if (queryError) {
        setError(friendlyDbError(queryError, 'Could not load requests.'))
        setLoading(false)
        return
      }
      setError(null)

      let rows = (data ?? []) as unknown as RequestRow[]

      // Fetch school_id from student_profiles for school filter
      if (schoolFilter !== 'all' && rows.length > 0) {
        const userIds = [...new Set(rows.map((r) => r.student_user_id))]
        const { data: profiles } = await supabase
          .from('student_profiles')
          .select('user_id, school_id')
          .in('user_id', userIds)
        const schoolMap = new Map((profiles ?? []).map((p: { user_id: string; school_id: string | null }) => [p.user_id, p.school_id]))
        rows = rows.filter((r) => schoolMap.get(r.student_user_id) === schoolFilter)
      }

      // Search filter
      if (search.trim()) {
        const q2 = search.toLowerCase()
        rows = rows.filter(
          (r) =>
            r.request_number.toLowerCase().includes(q2) ||
            studentName(r).toLowerCase().includes(q2),
        )
      }

      setRequests(rows)
      setLoading(false)
    })
  }, [statusFilter, search, schoolFilter])

  if (loading) return <Spinner />

  return (
    <div className="space-y-4">
      <PageHeader title="Requests" subtitle="Search, filter and manage clearance requests" />

      {error && <Alert kind="error">{error}</Alert>}

      <div className="flex flex-col gap-3 md:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            className="pl-9"
            placeholder="Search by name or request ID…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-full md:w-auto"
          aria-label="Filter by status"
        >
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s === 'all' ? 'All statuses' : (requestStatusLabel[s as keyof typeof requestStatusLabel] ?? s)}
            </option>
          ))}
        </Select>
        <Select
          value={schoolFilter}
          onChange={(e) => setSchoolFilter(e.target.value)}
          className="w-full md:w-auto"
          aria-label="Filter by school"
        >
          <option value="all">All schools</option>
          {schools.map((s) => (
            <option key={s.id} value={s.id}>{s.short_name ?? s.name}</option>
          ))}
        </Select>
      </div>

      {requests.length === 0 ? (
        <EmptyState title="No requests found" message="Try changing the filter or search term." />
      ) : (
        <>
          {/* Mobile cards */}
          <div className="space-y-2 md:hidden">
            {requests.map((r) => (
              <Link key={r.id} to={`/admin/requests/${r.id}`}>
                <Card className="transition hover:border-brand-300">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-800">{studentName(r)}</p>
                      <p className="font-mono text-xs text-slate-400">{r.request_number}</p>
                    </div>
                    <Badge status={r.status} />
                  </div>
                  <p className="mt-2 text-[11px] text-slate-400">{formatDateTime(r.created_at)}</p>
                </Card>
              </Link>
            ))}
          </div>

          {/* Desktop table */}
          <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Student</th>
                  <th className="px-4 py-3 font-semibold">Request</th>
                  <th className="px-4 py-3 font-semibold">Created</th>
                  <th className="px-4 py-3 text-right font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {requests.map((r) => (
                  <tr key={r.id} className="transition hover:bg-brand-50/40">
                    <td className="px-4 py-3 font-medium text-slate-800">
                      <Link to={`/admin/requests/${r.id}`} className="hover:text-brand-700">
                        {studentName(r)}
                      </Link>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">{r.request_number}</td>
                    <td className="px-4 py-3 text-slate-400">{formatDateTime(r.created_at)}</td>
                    <td className="px-4 py-3 text-right"><Badge status={r.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
