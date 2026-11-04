import { supabase } from './supabase'

function storagePath(bucket: string, value: string): string | null {
  if (!/^https?:\/\//i.test(value)) return value.replace(/^\/+/, '')
  const markers = [`/storage/v1/object/public/${bucket}/`, `/storage/v1/object/sign/${bucket}/`]
  for (const marker of markers) {
    const index = value.indexOf(marker)
    if (index !== -1) {
      const raw = value.slice(index + marker.length).split('?')[0]
      try {
        return decodeURIComponent(raw)
      } catch {
        return raw
      }
    }
  }
  return null
}

/*
 * Documents live in private buckets, but older rows stored a public URL.
 * Turn either form into a short-lived signed URL; if the value is an
 * external URL we don't own, leave it untouched.
 */
export async function signedDocUrl(
  bucket: string,
  value: string | null | undefined,
  expiresIn = 60 * 60,
): Promise<string | null> {
  if (!value) return null
  const path = storagePath(bucket, value)
  if (!path) return value
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, expiresIn)
  if (error || !data?.signedUrl) {
    if (/^https?:\/\//i.test(value)) return value
    return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl
  }
  return data.signedUrl
}
