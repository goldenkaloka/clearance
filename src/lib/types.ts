export type Role = 'student' | 'admin'

export interface Profile {
  id: string
  full_name: string
  phone: string | null
  email: string | null
  role: Role
  status: 'active' | 'inactive'
  created_at: string
}

export interface StudentProfile {
  id: string
  user_id: string
  registration_number: string | null
  programme: string | null
  school: string | null
  graduation_year: number | null
  school_id: string | null
  programme_id: string | null
  created_at: string
}

export interface School {
  id: string
  name: string
  short_name: string | null
  order: number
  active: boolean
}

export interface Programme {
  id: string
  school_id: string
  name: string
  code: string | null
  order: number
  active: boolean
}

export type RequestStatus =
  | 'submitted'
  | 'in_progress'
  | 'action_required'
  | 'final_verification'
  | 'completed'
  | 'cancelled'

export interface ClearanceRequest {
  id: string
  request_number: string
  student_user_id: string
  service_name: string
  status: RequestStatus
  passport_photo_url: string | null
  library_receipt_url: string | null
  priority: 'normal' | 'high'
  current_note: string | null
  created_at: string
  updated_at: string
  completed_at: string | null
  student?: {
    full_name?: string | null
    phone?: string | null
    email?: string | null
    registration_number?: string | null
    programme?: string | null
    school?: string | null
    graduation_year?: number | null
    student_profiles?: {
      registration_number?: string | null
      school?: string | null
      school_id?: string | null
      programme?: string | null
    }[] | null
  } | null
}

export type TaskStatus = 'pending' | 'in_progress' | 'action_required' | 'completed' | 'failed'

export interface ClearanceTask {
  id: string
  request_id: string
  stage_id: string
  status: TaskStatus
  notes: string | null
  started_at: string | null
  completed_at: string | null
  updated_at: string
  stage?: { id: string; name: string; order: number }
}

export interface Evidence {
  id: string
  task_id: string
  file_path: string
  file_name: string
  uploaded_by: string | null
  created_at: string
}

export interface Notification {
  id: string
  user_id: string
  title: string
  message: string
  type: string
  read: boolean
  link: string | null
  created_at: string
}

export interface AuditLog {
  id: string
  user_id: string | null
  action: string
  request_id: string | null
  metadata: Record<string, unknown> | null
  created_at: string
}

export interface Stage {
  id: string
  name: string
  description: string | null
  order: number
  active: boolean
}
