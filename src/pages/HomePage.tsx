import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useBackend } from '@/features/backend/backend-context'
import { availableMates } from '@/features/mates/catalog'
import { beginTour } from '@/features/tour/tour-start'
import { AttendanceProvider } from '@/features/attendance/AttendanceProvider'
import { HomeHero } from '@/features/home/components/HomeHero'
import { HomeMateSection } from '@/features/home/components/HomeMateSection'
import { NotificationStack } from '@/shared/ui/NotificationStack'
import { enqueueNotification, type NotificationItem } from '@/shared/ui/notification-queue'
import '@/features/mates/mates.css'
import '@/features/home/home.css'

export default function HomePage() {
  const location = useLocation()
  const navigate = useNavigate()
  const { refreshHome, reload, status, error, home, homeContentVersion } = useBackend()
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const heading = useRef<HTMLHeadingElement>(null)
  const mates = availableMates(home)
  // Old 「사용법 보기」 links (`?tutorial=1`) open the tour from its start.
  const legacyTutorial = new URLSearchParams(location.search).get('tutorial') === '1'
  useEffect(() => {
    if (legacyTutorial) navigate(beginTour('/'), { replace: true })
  }, [legacyTutorial, navigate])
  const showError = useCallback((text: string) => {
    const notice: NotificationItem = { id: 'home-connection', tone: 'error', title: '앱 연결 실패', text }
    setNotifications(current => enqueueNotification(current, notice))
  }, [])
  useEffect(() => {
    if (status !== 'error') return
    const frame = requestAnimationFrame(() => showError(error || '앱에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.'))
    return () => cancelAnimationFrame(frame)
  }, [status, error, showError])
  useEffect(() => {
    if (status !== 'ready') return
    let alive = true
    void refreshHome().catch(reason => { if (alive) showError(reason instanceof Error ? reason.message : '홈을 새로 불러오지 못했어요.') })
    return () => { alive = false }
  }, [status, homeContentVersion, refreshHome, showError])
  return <AttendanceProvider>
    <HomeHero mate={mates[0] ?? null} />
    <HomeMateSection ref={heading} mates={mates} onRetry={() => { void reload() }} />
    <NotificationStack items={notifications} onDismiss={id => setNotifications(current => current.filter(item => item.id !== id))} />
  </AttendanceProvider>
}
