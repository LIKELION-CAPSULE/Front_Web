import type { VideoPipOptions, VideoPipStats } from '../video-pip'

/**
 * Safari 미니 모드 스파이크: a small fixed panel (dev / mock, `?safariPip=1` only) with the live preview — the very
 * <video> that goes into the PiP window — and the numbers the spike asks the user's Safari to confirm: frames drawn
 * and frames the video showed while the tab was hidden, draw time, the Media Session buttons that arrived.
 */
export function VideoPipDiagnostics({ stats, options, attachPreview }: {
  stats: VideoPipStats
  options: VideoPipOptions
  /** Puts the PiP's <video> into the preview box. */
  attachPreview: (host: HTMLElement | null) => void
}) {
  return (
    <aside
      aria-label="미니 모드(보기 전용) 진단"
      style={{
        position: 'fixed', left: 12, bottom: 76, zIndex: 80, width: 236, padding: 10, borderRadius: 12,
        background: 'rgba(16, 12, 32, .82)', color: '#fff', font: '500 11px/1.45 ui-monospace, SFMono-Regular, monospace',
        boxShadow: '0 6px 24px rgba(0,0,0,.25)',
      }}
    >
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        <div ref={attachPreview} style={{ width: 64, height: 80, flex: 'none', borderRadius: 6, overflow: 'hidden', background: '#000' }} />
        <div>
          <strong style={{ fontSize: 12 }}>video PiP 스파이크</strong>
          <div>{options.mode} · {options.fps}fps · {options.capture} · ×{options.scale}{options.live ? ' · live' : ''}</div>
          <div>상태 {stats.status} · 시계 {stats.clock}</div>
          <div>그림 {stats.frames} (숨김 {stats.hiddenFrames})</div>
          <div>영상 {stats.videoFrames} (숨김 {stats.hiddenVideoFrames})</div>
          <div>{stats.fps}fps · {stats.drawMs}ms/프레임</div>
        </div>
      </div>
      {stats.lastHidden && (
        <div style={{ marginTop: 6 }}>
          마지막 숨김 {stats.lastHidden.seconds}s → 그림 {stats.lastHidden.frames} · 영상 {stats.lastHidden.videoFrames}
          {' '}({stats.lastHidden.seconds > 0 ? (stats.lastHidden.frames / stats.lastHidden.seconds).toFixed(1) : 0}fps)
        </div>
      )}
      {stats.error && <div style={{ marginTop: 6, color: '#ffb4b4' }}>{stats.error}</div>}
      {stats.log.length > 0 && (
        <ol style={{ margin: '6px 0 0', padding: 0, listStyle: 'none', opacity: 0.85 }}>
          {stats.log.map((line, index) => <li key={index}>{line}</li>)}
        </ol>
      )}
    </aside>
  )
}
