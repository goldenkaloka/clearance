import type { RequestStatus, TaskStatus } from './types'

export const requestStatusLabel: Record<RequestStatus, string> = {
  submitted: 'Submitted',
  in_progress: 'In Progress',
  action_required: 'Action Required',
  final_verification: 'Final Verification',
  completed: 'Completed',
  cancelled: 'Cancelled',
}

export const taskStatusLabel: Record<TaskStatus, string> = {
  pending: 'Pending',
  in_progress: 'In Progress',
  action_required: 'Action Required',
  completed: 'Completed',
  failed: 'Failed',
}

export function dashboardFor(role: string | null | undefined): string {
  if (role === 'admin') return '/admin'
  return '/student'
}

export function homeFor(role: string | null | undefined): string {
  return role === 'admin' ? '/admin' : '/'
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return 'x'
  const d = new Date(iso)
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return 'x'
  const d = new Date(iso)
  return `${formatDate(iso)} - ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return 'x'
  const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
  if (seconds < 60) return 'just now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  return `${days}d ago`
}

export function isSameLocalDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

export const statusColor: Record<string, string> = {
  pending: 'bg-slate-100 text-slate-600',
  in_progress: 'bg-amber-100 text-amber-700',
  action_required: 'bg-red-100 text-red-700',
  completed: 'bg-emerald-100 text-emerald-700',
  failed: 'bg-rose-100 text-rose-700',
  submitted: 'bg-sky-100 text-sky-700',
  final_verification: 'bg-purple-100 text-purple-700',
  cancelled: 'bg-slate-200 text-slate-600',
}

export const STEP_ORDER: Record<RequestStatus, number> = {
  submitted: 0,
  in_progress: 1,
  action_required: 1,
  final_verification: 2,
  completed: 3,
  cancelled: -1,
}

export const STEPS = ['Submitted', 'In Progress', 'Final Verification', 'Completed']

interface DbErrorLike {
  code?: string
  message?: string
  details?: string
  hint?: string
  status?: number
}

export function friendlyDbError(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const e = (err ?? {}) as DbErrorLike
  const code = String(e.code ?? '')
  const haystack = `${e.message ?? ''} ${e.details ?? ''} ${e.hint ?? ''}`.toLowerCase()

  if (code === '23505' || haystack.includes('duplicate key value')) {
    if (haystack.includes('registration_number') || haystack.includes('student_profiles_reg_idx')) {
      return 'This registration number is already used by another account. Sign in with the correct account or contact support.'
    }
    if (haystack.includes('request_number')) {
      return 'This request number was just taken. Please submit again.'
    }
    if (haystack.includes('clearance_tasks') || (haystack.includes('request_id') && haystack.includes('stage_id'))) {
      return 'This request was already submitted. Check your dashboard instead of resubmitting.'
    }
    if (haystack.includes('phone') && haystack.includes('profiles')) {
      return 'This phone number is already registered to another account.'
    }
    return 'This record already exists. It looks like it was submitted before. Check your dashboard.'
  }

  if (code === '23503' || haystack.includes('violates foreign key')) {
    return 'A related record (school, programme or request) could not be found. Refresh and try again.'
  }

  if (code === '23502' || haystack.includes('violates not-null')) {
    return 'A required field is missing. Fill in every required field and try again.'
  }

  if (code === '42501' || haystack.includes('permission denied') || haystack.includes('row-level security')) {
    return "You don't have permission to do that. Sign in again and retry."
  }

  if (code === 'PGRST116' || haystack.includes('0 rows') || haystack.includes('no rows')) {
    return 'Record not found. It may have been removed. Refresh the page.'
  }

  if (code === '22P02' || haystack.includes('invalid input syntax')) {
    return 'One of the values looks invalid. Check your entries and try again.'
  }

  if (typeof e.message === 'string' && e.message && !e.message.toLowerCase().includes('duplicate key value')) {
    return e.message
  }
  return fallback
}
