import { questionMedia, type Media, type Quiz } from './types'
import { online, supabase } from './transport'
import { isImageItem } from './items'

/** Private storage bucket for quiz media. Only the logged-in quizmaster can read or upload. */
export const BUCKET = 'quiz-media'
/** Signed links stay valid this long (one quiz evening plus buffer). */
const SIGN_SECONDS = 24 * 60 * 60

const PUBLIC_BASE = import.meta.env.BASE_URL + 'media/'

/** File name a question refers to, or null for external links. */
export function mediaName(src: string): string | null {
  if (/^(https?:|data:|blob:)/.test(src)) return null
  const rest = src.startsWith(PUBLIC_BASE) ? src.slice(PUBLIC_BASE.length) : src
  if (rest.includes('/')) return null
  try { return decodeURIComponent(rest) } catch { return rest }
}

export function quizMediaNames(quiz: Quiz): string[] {
  const names = new Set<string>()
  for (const r of quiz.rounds) for (const q of r.questions) {
    for (const m of [...questionMedia(q), q.solutionMedia]) {
      const n = m && mediaName(m.src)
      if (n) names.add(n)
    }
    if (q.type === 'order') for (const o of q.options ?? []) {
      const n = isImageItem(o) && mediaName(o)
      if (n) names.add(n)
    }
  }
  return [...names]
}

export type Signed = Record<string, string>

/** Replaces a file name by its signed link; unknown names fall back to the public demo folder. */
export function resolveMedia(m: Media, signed: Signed): Media {
  const n = mediaName(m.src)
  if (n === null) return m
  return { ...m, src: signed[n] ?? PUBLIC_BASE + encodeURIComponent(n) }
}

export async function currentUser(): Promise<string | null> {
  if (!online) return null
  const { data } = await supabase().auth.getSession()
  return data.session?.user.email ?? null
}

export async function signIn(email: string, password: string) {
  const { error } = await supabase().auth.signInWithPassword({ email, password })
  if (error) throw new Error(error.message === 'Invalid login credentials' ? 'E-Mail oder Passwort falsch' : error.message)
}

export async function signOut() { await supabase().auth.signOut() }

export interface StoredFile { name: string; size: number }

export async function listFiles(): Promise<StoredFile[]> {
  const { data, error } = await supabase().storage.from(BUCKET).list('', { limit: 1000, sortBy: { column: 'name', order: 'asc' } })
  if (error) throw new Error(error.message)
  return data.filter(f => f.id).map(f => ({ name: f.name, size: Number(f.metadata?.size ?? 0) }))
}

export async function uploadFile(file: File) {
  const { error } = await supabase().storage.from(BUCKET).upload(file.name, file, { upsert: true, contentType: file.type || undefined })
  if (error) throw new Error(`${file.name}: ${error.message}`)
}

export async function deleteFiles(names: string[]) {
  const { error } = await supabase().storage.from(BUCKET).remove(names)
  if (error) throw new Error(error.message)
}

/** Signed links for the given file names. Missing files are left out. */
export async function signAll(names: string[]): Promise<Signed> {
  if (!names.length || !(await currentUser())) return {}
  const { data, error } = await supabase().storage.from(BUCKET).createSignedUrls(names, SIGN_SECONDS)
  if (error) throw new Error(error.message)
  const out: Signed = {}
  for (const d of data) if (d.signedUrl && !d.error && d.path) out[d.path] = d.signedUrl
  return out
}
