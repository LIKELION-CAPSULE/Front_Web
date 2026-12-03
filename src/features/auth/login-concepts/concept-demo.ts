import { createContext, useContext } from 'react'

/** The concepts' buttons never sign in: they say so in a toast (ConceptDemoProvider). */
export const ConceptDemoContext = createContext<(action: string) => void>(() => {})

export function useConceptDemo() {
  return useContext(ConceptDemoContext)
}
