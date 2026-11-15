import { useState, type ReactNode } from 'react'
import { itemIconUrl, type IconCategory } from '../rules/icons'
import './ItemIcon.css'

type Props = {
  category: IconCategory
  /** The item key (the icon file's name). Null/empty: no icon. */
  itemKey: string | null | undefined
  /** Pixel size (square). */
  size?: number
  /** Shown instead when there is no icon (default: nothing). */
  fallback?: ReactNode
}

/**
 * An item's icon (public/icons/<category>/<key>.svg). Decorative: the item's name is always shown next to it.
 * Hides itself when the file is missing (e.g. a new item added without an icon).
 */
export default function ItemIcon({ category, itemKey, size = 22, fallback = null }: Props) {
  const src = itemKey ? itemIconUrl(category, itemKey) : null
  const [failed, setFailed] = useState<string | null>(null)
  if (!src || failed === src) return <>{fallback}</>
  return (
    <img
      className="item-icon"
      src={src}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      draggable={false}
      onError={() => setFailed(src)}
    />
  )
}
