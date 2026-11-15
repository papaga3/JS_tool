import { useState } from 'react'
import { DEFAULT_MONSTER_TOKEN, monsterTokenUrl } from '../rules/monsters'
import './MonsterToken.css'

type Props = {
  /** Token path under public/assets/ (a monster's `token`). Missing or broken: the default token. */
  token: string | null | undefined
  /** Pixel size (square). The tiles are 32×32 pixel art, so multiples of 32 look sharpest. */
  size?: number
}

/**
 * A monster's token (its portrait, like a mini). Decorative: the name is always shown next to it.
 * Falls back to the default token if the file is missing, and hides itself if that is missing too.
 */
export default function MonsterToken({ token, size = 32 }: Props) {
  const [failed, setFailed] = useState<string[]>([])
  const own = monsterTokenUrl(token)
  const fallback = monsterTokenUrl(DEFAULT_MONSTER_TOKEN)
  const src = !failed.includes(own) ? own : !failed.includes(fallback) ? fallback : null
  if (!src) return null
  return (
    <img
      className="monster-token"
      src={src}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      draggable={false}
      onError={() => setFailed((f) => [...f, src])}
    />
  )
}
