import { itemLabel } from '../lib/items'

/** One sort item: picture if the item is an image file, otherwise text. */
export function OrderItem({ item, images, className, onZoom }: {
  item: string; images?: Record<string, string>; className?: string; onZoom?: (src: string) => void
}) {
  const src = images?.[item]
  if (!src) return <span className={className}>{item}</span>
  return (
    <img className="order-img" src={src} alt={itemLabel(item)} draggable={false}
      onClick={onZoom ? () => onZoom(src) : undefined} />
  )
}

/** Row of pictures: shuffled with letters (question) or in the correct order with numbers (solution). */
export function OrderImageRow({ items, images, numbered, big }: { items: string[]; images: Record<string, string>; numbered?: boolean; big?: boolean }) {
  return (
    <div className={'order-imgs' + (big ? ' big' : '')}>
      {items.map((it, i) => (
        <figure key={it}>
          <OrderItem item={it} images={images} />
          <figcaption>{numbered ? `${i + 1}.` : String.fromCharCode(65 + i)}</figcaption>
        </figure>
      ))}
    </div>
  )
}
