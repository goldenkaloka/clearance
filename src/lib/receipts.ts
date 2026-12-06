import { supabase } from './supabase'

export const MAX_RECEIPT_BYTES = 8 * 1024 * 1024
const RECEIPT_BUCKET = 'student-documents'
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'application/pdf']

export function receiptFileError(file: File): string | null {
  if (!ALLOWED_TYPES.includes(file.type)) return 'Receipt must be JPG, PNG, or PDF.'
  if (file.size > MAX_RECEIPT_BYTES) return 'Receipt file too large. Max 8MB.'
  return null
}

export async function uploadLibraryReceipt(
  userId: string,
  file: File,
): Promise<{ url: string | null; error: string | null }> {
  const invalid = receiptFileError(file)
  if (invalid) return { url: null, error: invalid }

  const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
  const path = `${userId}/library-receipt-${Date.now()}-${safe}`
  const { error } = await supabase.storage
    .from(RECEIPT_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: true })

  if (error) return { url: null, error: `Upload failed: ${error.message}` }

  const url = supabase.storage.from(RECEIPT_BUCKET).getPublicUrl(path).data.publicUrl
  return { url, error: null }
}

export async function saveLibraryReceipt(
  requestId: string,
  userId: string,
  url: string,
): Promise<string | null> {
  const { error: rpcError } = await supabase.rpc('attach_library_receipt', {
    p_request_id: requestId,
    p_receipt_url: url,
  })
  if (!rpcError) return null

  // Older projects may not have the helper function yet; fall back to RLS.
  const { error: updateError } = await supabase
    .from('clearance_requests')
    .update({ library_receipt_url: url })
    .eq('id', requestId)
    .eq('student_user_id', userId)

  return updateError ? rpcError.message : null
}

export async function uploadAndSaveLibraryReceipt(
  requestId: string,
  userId: string,
  file: File,
): Promise<{ url: string | null; error: string | null }> {
  const { url, error } = await uploadLibraryReceipt(userId, file)
  if (!url) return { url: null, error }

  const saveError = await saveLibraryReceipt(requestId, userId, url)
  if (saveError) return { url: null, error: saveError }

  return { url, error: null }
}
