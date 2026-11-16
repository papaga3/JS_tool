import { useEffect, useRef, useState } from 'react'
import {
  CREDIT_CATEGORIES,
  ICON_CATEGORY_LABELS,
  creditsByAuthor,
  parseCreditsTable,
  type IconCredit,
} from '../rules/credits'
import type { IconCategory } from '../rules/icons'
import ItemIcon from './ItemIcon'
import './CharacterCreator.css'
import './CreditsWindow.css'

type Props = { open: boolean; onClose: () => void }

type Loaded = { category: IconCategory; credits: IconCredit[] }[]

const creditsUrl = (category: IconCategory) => `${import.meta.env.BASE_URL}icons/${category}/CREDITS.md`

/**
 * The Credits window (the tab at the bottom right): the icons (game-icons.net, CC BY 3.0, every icon listed
 * from public/icons/<category>/CREDITS.md), the Basic Fantasy RPG material (CC BY-SA 4.0), and the solo
 * rules the app follows.
 */
export default function CreditsWindow({ open, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  // The icon credits are fetched the first time the window opens.
  useEffect(() => {
    if (!open || loaded) return
    let cancelled = false
    Promise.all(
      CREDIT_CATEGORIES.map(async (category) => {
        const res = await fetch(creditsUrl(category))
        return { category, credits: res.ok ? parseCreditsTable(await res.text()) : [] }
      }),
    )
      .then((all) => {
        if (!cancelled) setLoaded(all)
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(`Couldn't load the icon credits: ${(err as Error).message}`)
      })
    return () => {
      cancelled = true
    }
  }, [open, loaded])

  const all = loaded?.flatMap((l) => l.credits) ?? []

  return (
    <dialog
      ref={dialogRef}
      className="shop creator credits"
      aria-labelledby="credits-title"
      onClose={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <header className="shop-header">
        <h2 id="credits-title">Credits</h2>
        <button type="button" className="shop-close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </header>
      <div className="shop-panel credits-body">
        <section>
          <h3>Rules</h3>
          <p>
            <strong>Basic Fantasy Role-Playing Game</strong>, 4th Edition, © 2006–2025 Chris Gonnerman and contributors,{' '}
            <a href="https://www.basicfantasy.org" target="_blank" rel="noreferrer">
              basicfantasy.org
            </a>
            , licensed under{' '}
            <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">
              CC BY-SA 4.0
            </a>
            . The monster list is converted from the official BFRPG bestiary data (
            <a href="https://github.com/Solomoriah/BFRPG-Bestiary" target="_blank" rel="noreferrer">
              Solomoriah/BFRPG-Bestiary
            </a>
            , CC BY-SA 4.0): stat format changed, names of same-named monsters given their hit dice. The magic items found
            as treasure (wands, staves, rods, miscellaneous and rare items, scrolls) and their tables are converted from
            Part 7 (Treasure). The converted data is shared under the same licence.
          </p>
          <p>
            Where monsters live (terrains, encounter level, frequency) and the terrain codes come from the{' '}
            <a href="https://greyhawk.games/wizardawn/data/data_bfrpg.txt" target="_blank" rel="noreferrer">
              Basic Fantasy data file
            </a>{' '}
            of <strong>Wizardawn</strong> (© 2006–2026 Wizardawn Entertainment), published under the Open Game License
            1.0a. That data (the terrain names and codes, and where each monster lives) is the app's only Open Game
            Content, used under the{' '}
            <a href={`${import.meta.env.BASE_URL}licenses/OGL-1.0a.txt`} target="_blank" rel="noreferrer">
              Open Game License 1.0a (full text, designation of Open Game Content and copyright notices)
            </a>
            .
          </p>
          <p>
            The solo rules follow the mechanics of <strong>Scarlet Heroes</strong> by Kevin Crawford (Sine Nomine
            Publishing), and NPCs are generated the way <strong>UNE: The Universal NPC Emulator</strong> by Zach Best
            (Conjecture Games) describes. Only the mechanics are implemented; no text or tables from these books are
            included. This app is not affiliated with or endorsed by their authors or publishers.
          </p>
        </section>

        <section>
          <h3>Icons</h3>
          <p>
            Icons from{' '}
            <a href="https://game-icons.net" target="_blank" rel="noreferrer">
              game-icons.net
            </a>
            , licensed under{' '}
            <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noreferrer">
              CC BY 3.0
            </a>
            , unmodified.
            {all.length > 0 && (
              <>
                {' '}
                {all.length} icons by{' '}
                {creditsByAuthor(all)
                  .map((a) => `${a.author} (${a.count})`)
                  .join(', ')}
                .
              </>
            )}
          </p>
          {error && <p className="combat-error">{error}</p>}
          {!loaded && !error && <p className="npc-empty">Loading the icon list…</p>}
          {loaded?.map(
            ({ category, credits }) =>
              credits.length > 0 && (
                <details key={category} className="credits-category">
                  <summary>
                    {ICON_CATEGORY_LABELS[category]} ({credits.length})
                  </summary>
                  <ul className="credits-icons">
                    {credits.map((c) => (
                      <li key={c.file}>
                        <ItemIcon category={category} itemKey={c.file.replace(/\.svg$/, '')} size={20} />
                        <a href={c.url} target="_blank" rel="noreferrer">
                          {c.icon}
                        </a>{' '}
                        <span className="plot-note">by {c.author}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              ),
          )}
        </section>
      </div>
    </dialog>
  )
}
