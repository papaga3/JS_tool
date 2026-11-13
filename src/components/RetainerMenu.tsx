import { useEffect, useRef } from 'react'
import type { RetainerCandidate } from '../rules/retainers'

type Props = {
  open: boolean
  onClose: () => void
  /** Generated when "Seek retainers" is pressed. */
  candidates: readonly RetainerCandidate[]
}

/**
 * The retainer hiring menu, opened by "Seek retainers".
 * Hiring is not implemented yet: it waits for the user's generation algorithm.
 */
export default function RetainerMenu({ open, onClose, candidates }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={dialogRef}
      className="shop retainer-menu"
      aria-labelledby="retainer-title"
      onClose={onClose}
    >
      <header className="shop-header">
        <h2 id="retainer-title">Seek Retainers</h2>
        <span className="shop-purse" />
        <button type="button" className="shop-close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </header>
      <div className="shop-panel">
        {candidates.length === 0 ? (
          <p className="shop-empty">No one has answered your call yet.</p>
        ) : (
          <table className="shop-table">
            <thead>
              <tr>
                <th>Candidate</th>
              </tr>
            </thead>
            <tbody>
              {candidates.map((c) => (
                <tr key={c.id}>
                  <td className="shop-name">{c.name}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </dialog>
  )
}
