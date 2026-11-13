import {
  createContext,
  useContext,
  type FocusEvent,
  type MouseEvent,
} from 'react'
import type { ItemInfo } from '../../rules/itemInfo'

/** Props to spread on any element that should show an item info window. */
export type ItemInfoBindings = {
  className: string
  tabIndex: number
  onMouseEnter: (e: MouseEvent) => void
  onMouseMove: (e: MouseEvent) => void
  onMouseLeave: () => void
  onContextMenu: (e: MouseEvent) => void
  onFocus: (e: FocusEvent) => void
  onBlur: () => void
}

/** `bindItemInfo(info)` → props: hover shows a tooltip, right-click pins it like a context menu. */
export type BindItemInfo = (info: ItemInfo) => ItemInfoBindings

export const ItemInfoContext = createContext<BindItemInfo | null>(null)

export function useItemInfo(): BindItemInfo {
  const bind = useContext(ItemInfoContext)
  if (!bind) throw new Error('useItemInfo must be used inside <ItemInfoProvider>')
  return bind
}
