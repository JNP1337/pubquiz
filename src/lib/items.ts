/** Sort items (»Reihenfolge«) can be text or an image file name such as »bild1.jpg«. */
const IMG_RE = /\.(jpe?g|png|gif|webp|svg|avif|bmp)(\?.*)?$/i

export const isImageItem = (s: string) => IMG_RE.test(s.trim())

/** Readable name of an item: image file names without folder and extension, text unchanged. */
export function itemLabel(s: string): string {
  if (!isImageItem(s)) return s
  const base = s.split('?')[0].split('/').pop() ?? s
  let name = base
  try { name = decodeURIComponent(base) } catch { /* keep raw */ }
  return name.replace(/\.[^.]+$/, '')
}
