import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button } from '@/shared/ui/Button'
import { CapsuleEmptyState } from '@/shared/ui/CapsuleEmptyState'

/**
 * The last guard around the whole app (bootstrap.tsx). A screen that cannot render — most often a chunk a deploy has
 * replaced, still missing after chunk-recovery.ts's one reload — used to leave a blank page. Now: the shared empty
 * state (capsule still + one line) with 「새로고침」. Screens that have their own boundary (the login stage's
 * ChunkBoundary) keep handling their part; only what reaches the top lands here.
 *
 * A running call is kept on the server: a reload resumes it from there (active connection), so nothing is ended here.
 * Development keeps React's own error log in the console and also shows the message under the line.
 */
export class AppErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: unknown): { error: Error } {
    return { error: error instanceof Error ? error : new Error(String(error)) }
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    if (import.meta.env.DEV) console.error('AppErrorBoundary', error, info.componentStack)
  }

  render(): ReactNode {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <main className="app-error-screen" role="alert">
        <h1 className="sr-only">화면을 불러오는 중 문제가 발생했어요</h1>
        <CapsuleEmptyState
          message="문제가 생겼어요. 새로고침하면 다시 이어져요."
          action={
            <div className="flex flex-wrap justify-center gap-3">
              <Button variant="secondary" onClick={() => window.location.assign('/')}>홈으로</Button>
              <Button onClick={() => window.location.reload()}>새로고침</Button>
            </div>
          }
        />
        {import.meta.env.DEV && <pre className="app-error-screen-detail">{error.message}</pre>}
      </main>
    )
  }
}
