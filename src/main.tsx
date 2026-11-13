import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { loadItemCatalog } from './data/itemCatalog'

const root = createRoot(document.getElementById('root')!)
root.render(<p className="app-status">Loading game data…</p>)

// Items come from the ItemSource (JSON today, a database later). Load them once, then start the app,
// which reads the in-memory catalog synchronously from then on.
loadItemCatalog().then(
  () =>
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    ),
  (err: unknown) => {
    console.error(err)
    root.render(
      <p className="app-status app-status-error" role="alert">
        Couldn't load game data: {err instanceof Error ? err.message : String(err)}
      </p>,
    )
  },
)
