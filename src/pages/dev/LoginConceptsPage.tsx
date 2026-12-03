import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ConceptDemoProvider } from '@/features/auth/login-concepts/ConceptAuth'
import { ConceptCapsuleDoor } from '@/features/auth/login-concepts/ConceptCapsuleDoor'
import { ConceptWorldDialogue } from '@/features/auth/login-concepts/ConceptWorldDialogue'
import { ConceptCallPreview } from '@/features/auth/login-concepts/ConceptCallPreview'
import '@/features/auth/login-concepts/login-concepts.css'

/**
 * `/dev/login-concepts?c=a|b|c` (a-2: `?c=a&v=card`): three login screen concepts to click through before the real
 * `/login` changes. Development builds only (App.tsx registers the route behind `import.meta.env.DEV`); the buttons do
 * not sign in, they say 「시안」.
 */
const TABS = [
  { id: 'a', label: 'a · 캡슐 문', search: { c: 'a' } },
  { id: 'a2', label: 'a-2 · 카드 문', search: { c: 'a', v: 'card' } },
  { id: 'b', label: 'b · 세계관 대사창', search: { c: 'b' } },
  { id: 'c', label: 'c · 통화 미리보기', search: { c: 'c' } },
] as const

type TabId = (typeof TABS)[number]['id']

function tabOf(params: URLSearchParams): TabId {
  const concept = params.get('c')
  if (concept === 'b' || concept === 'c') return concept
  return params.get('v') === 'card' ? 'a2' : 'a'
}

export default function LoginConceptsPage() {
  const [params, setParams] = useSearchParams()
  const tab = tabOf(params)
  /** The bar folds to a small tab so a screenshot shows the concept alone (`?bar=0` starts folded). */
  const [barOpen, setBarOpen] = useState(() => params.get('bar') !== '0')
  useEffect(() => { document.title = '캡슐 CAPSULE · 로그인 시안' }, [])

  return (
    <ConceptDemoProvider>
      <div className="lc-root">
        {tab === 'a' && <ConceptCapsuleDoor key="a" variant="capsule" />}
        {tab === 'a2' && <ConceptCapsuleDoor key="a2" variant="card" />}
        {tab === 'b' && <ConceptWorldDialogue />}
        {tab === 'c' && <ConceptCallPreview />}
        <nav className="lc-devbar" aria-label="로그인 시안 고르기" data-open={barOpen || undefined}>
          {barOpen ? (
            <>
              <span className="lc-devbar-label">로그인 시안</span>
              {TABS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="lc-devbar-tab"
                  aria-pressed={item.id === tab}
                  onClick={() => setParams(item.search)}
                >
                  {item.label}
                </button>
              ))}
              <button type="button" className="lc-devbar-fold" aria-label="시안 탭 접기" onClick={() => setBarOpen(false)}>×</button>
            </>
          ) : (
            <button type="button" className="lc-devbar-tab" onClick={() => setBarOpen(true)}>시안 {TABS.find((item) => item.id === tab)?.id}</button>
          )}
        </nav>
      </div>
    </ConceptDemoProvider>
  )
}
