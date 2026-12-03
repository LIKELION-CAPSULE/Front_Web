import { useEffect, useState } from 'react'
import { ConnectionPip, type PipChat, type PipTalk } from '@/features/mates/components/ConnectionPip'
import type { PipLayout } from '@/features/mates/pip-overlay'
import { launchMates, type AvailableMate } from '@/features/mates/catalog'
import { sampleMateWorlds } from '@/features/mates/mate-world-samples'
import type { LiveAffinity } from '@/features/mates/call-affinity-live'
import { PUSH_TO_TALK_TEXT } from '@/features/mates/push-to-talk'
import './showcase.css'

/**
 * The PIP window preview (`pip-preview`, review only): the real ConnectionPip drawn into boxes of a PIP window's size,
 * one per state, because a Document Picture-in-Picture window cannot be captured automatically. Her still stands in
 * for the live model (the same as a model that failed). `?pipSize=360x554` sets the box (default 360 × 554);
 * `?pipState=listening` shows one state alone (`idle,long-open` a few). `?pipLayout=split,overlay` draws each state in both layouts side by side
 * (the overlay prototype, pip-overlay.ts); `?pipEpisode=5` takes that episode's background (5 is the brightest).
 */
const mate: AvailableMate = { ...launchMates[0]!, roomId: '990101', characterId: '990101' }
const episodeIndex = Math.min(4, Math.max(0, Number(new URLSearchParams(location.search).get('pipEpisode') || 1) - 1))
const ep01 = sampleMateWorlds('chaerin')[episodeIndex]!
const world = { episode: episodeIndex + 1, place: ep01.place!, title: ep01.title, placeholder: false }
const affinity = (view: Partial<LiveAffinity> = {}) => ({
  view: { stage: 3, top: false, ratio: 0.85, leftSeconds: 5400, held: false, ...view } satisfies LiveAffinity,
  stageName: '친구',
  nextStageName: '친한 친구',
})

const noop = () => {}
const talk = (patch: Partial<PipTalk> = {}): PipTalk => ({
  supported: true, listening: false, text: '', notice: '', disabled: false, start: noop, end: noop, status: 'idle', ...patch,
})
const LONG = '그래서 내가 말했잖아, 오늘은 진짜 수학 문제집 세 장만 하고 쉬자고. 근데 너 아까부터 한 장도 안 넘긴 거 알아? '
  + '…뭐, 나도 사실 영어 단어 외우다가 딴생각했으니까 할 말은 없지만. 그러니까 지금부터 딱 30분만 같이 집중하자. '
  + '끝나면 편의점 가서 딸기우유 사 줄게. 진짜야, 이번엔 약속 지킨다.'

/** The call's chat box (nothing is sent from the review). */
const chat = (patch: Partial<PipChat> = {}): PipChat => ({
  text: '', onChange: noop, onSend: async () => false, sendDisabled: false, waiting: false, ...patch,
})

type State = { key: string; label: string; props: Partial<Parameters<typeof ConnectionPip>[0]>; focusChat?: boolean }
const STATES: readonly State[] = [
  { key: 'default', label: '기본', props: { speech: '응, 천천히 해. 나 여기 있을게.', talk: talk() } },
  { key: 'speaking', label: '말하는 중', props: { speech: '창밖 좀 봐. …노을 지네. 뭐, 그렇다고.', speaking: true, talk: talk() } },
  { key: 'listening', label: '듣는 중', props: { speech: '응, 천천히 해. 나 여기 있을게.', talk: talk({ listening: true, status: 'listening', text: '오늘 수학 숙제 같이' }) } },
  { key: 'long', label: '긴 대사', props: { speech: LONG, speaking: true, talk: talk() } },
  { key: 'privacy', label: '첫 사용 안내', props: { speech: '응, 천천히 해. 나 여기 있을게.', talk: talk({ listening: true, status: 'listening', privacy: true }) } },
  { key: 'unsent', label: '다시 보내기', props: { speech: '응, 천천히 해. 나 여기 있을게.', talk: talk({ status: 'unsent', unsent: true, text: '오늘 수학 숙제 같이 하자', notice: PUSH_TO_TALK_TEXT.busyHeld, noticeTone: 'error', retry: noop, dismiss: noop }) } },
  { key: 'waiting', label: '답장 기다리는 중', props: { waiting: true, talk: talk() } },
  // 2026-12-03 (긴 답장 · 채팅): her long line once she is done (the box opens a moment after), and the chat box in use.
  { key: 'idle', label: '대기 (채팅 있음)', props: { speech: '응, 천천히 해. 나 여기 있을게.', talk: talk(), chat: chat() } },
  { key: 'long-open', label: '긴 답장 펼침', props: { speech: LONG, talk: talk(), chat: chat() } },
  { key: 'chat-focus', label: '채팅 입력 포커스', props: { speech: '응, 천천히 해. 나 여기 있을게.', talk: talk(), chat: chat({ text: '오늘 수학부터 할래' }) }, focusChat: true },
  { key: 'still', label: '정지 그림 · 배경 없음', props: { speech: '응, 천천히 해. 나 여기 있을게.', background: '/review-missing-background.webp', world: null, affinity: null, talk: talk({ supported: false }) } },
]

function size(value: string | null) {
  const match = value?.match(/^(\d{2,4})x(\d{2,4})$/)
  return match ? { width: Number(match[1]), height: Number(match[2]) } : { width: 360, height: 554 }
}

function PipFrame({ state, width, height, layout, bare = false }: { state: State; width: number; height: number; layout: PipLayout; bare?: boolean }) {
  // ConnectionPip portals into its host: this box of the window's size, once it is mounted.
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  // 채팅 입력 포커스: the box takes the focus (behind the dock's 「채팅」 button in a very small window: opened first).
  useEffect(() => {
    if (!host || !state.focusChat) return
    const timer = setTimeout(() => {
      const field = host.querySelector<HTMLTextAreaElement>('.connection-pip-chat textarea')
      if (field) field.focus()
      else host.querySelector<HTMLButtonElement>('.connection-pip-dock button[aria-controls]')?.click()
    }, 400)
    return () => clearTimeout(timer)
  }, [host, state.focusChat])
  const box = (
    <div ref={setHost} className={bare ? undefined : 'review-pip-window'} style={{ position: 'relative', overflow: 'hidden', width, height }}>
      {host && (
        <ConnectionPip
          target={window}
          host={host}
          mate={mate}
          stage={null}
          background={ep01.backgroundUrl}
          world={world}
          affinity={affinity()}
          time="00:12:34"
          onReturn={noop}
          onTapMate={noop}
          layout={layout}
          {...state.props}
        />
      )}
    </div>
  )
  if (bare) return box
  return (
    <figure className="review-pip-figure" data-pip-state={state.key} data-pip-layout={layout}>
      <figcaption className="type-caption text-muted">{state.label} · {layout}</figcaption>
      {box}
    </figure>
  )
}

export function PipShowcase() {
  const params = new URLSearchParams(location.search)
  const { width, height } = size(params.get('pipSize'))
  const asked = params.get('pipState')?.split(',') ?? []
  const only = STATES.filter(state => asked.includes(state.key))
  const states = only.length ? only : STATES
  const layouts = (params.get('pipLayout')?.split(',') ?? ['split']).filter((value): value is PipLayout => value === 'split' || value === 'overlay')
  // `?pipBare=1`: the first state in the first layout alone at the page's top left (screenshots of the window's size).
  if (params.get('pipBare')) return <PipFrame bare state={states[0]!} width={width} height={height} layout={layouts[0] ?? 'split'} />
  return (
    <main className="review-showcase review-pip">
      <header>
        <h1 className="type-page-title">미니 모드 창 미리보기</h1>
        <p className="type-body text-muted">실제 <code>ConnectionPip</code>을 미니 모드 창 크기({width}×{height}) 상자에 그렸어요. 메이트는 정지 그림(모델을 못 불러온 경우와 같음)이에요.</p>
      </header>
      <div className="review-pip-grid">
        {states.flatMap(state => (layouts.length ? layouts : ['split' as const]).map(layout => (
          <PipFrame key={`${state.key}:${layout}`} state={state} width={width} height={height} layout={layout} />
        )))}
      </div>
    </main>
  )
}
