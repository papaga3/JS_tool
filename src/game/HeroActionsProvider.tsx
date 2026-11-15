import { useMemo, useRef, type ReactNode } from 'react'
import { HeroActionsContext, type HeroActions, type HeroActionsContextValue } from './HeroActionsContext'

/** Holds the hero actions the character sheet registers (see HeroActionsContext). */
export default function HeroActionsProvider({ children }: { children: ReactNode }) {
  const actions = useRef<HeroActions | null>(null)
  const value = useMemo<HeroActionsContextValue>(
    () => ({
      register: (a) => {
        actions.current = a
      },
      current: () => actions.current,
    }),
    [],
  )
  return <HeroActionsContext.Provider value={value}>{children}</HeroActionsContext.Provider>
}
