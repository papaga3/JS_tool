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

/** `pinItemInfo(info, x, y)` opens the info window pinned at a screen point (like a right-click on an item). */
export type PinItemInfo = (info: ItemInfo, x: number, y: number) => void

export const PinItemInfoContext = createContext<PinItemInfo | null>(null)

export function usePinItemInfo(): PinItemInfo {
  const pin = useContext(PinItemInfoContext)
  if (!pin) throw new Error('usePinItemInfo must be used inside <ItemInfoProvider>')
  return pin
}

export function useItemInfo(): BindItemInfo {
  const bind = useContext(ItemInfoContext)
  if (!bind) throw new Error('useItemInfo must be used inside <ItemInfoProvider>')
  return bind
}
