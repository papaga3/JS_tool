import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    // Loads the item catalog before tests (rules read items through it).
    setupFiles: ['src/test/setup.ts'],
  },
})
