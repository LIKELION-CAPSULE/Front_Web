import { useLayoutEffect, useRef } from 'react'
import type { VideoPipStats } from '../video-pip'

/**
 * 미니 모드(보기 전용) diagnostics — development only, `?safariPip=debug`: a preview of the stream going into the PiP
 * window, frames drawn (and while the tab was hidden), and the window's buttons as they arrive.
 */
export function VideoPipDiagnostics({ stats, stream }: { stats: VideoPipStats; stream: MediaStream | null }) {
  const preview = useRef<HTMLVideoElement>(null)
  useLayoutEffect(() => {
    const video = preview.current
    if (!video) return
    video.srcObject = stream
    if (stream) void video.play().catch(() => {})
  }, [stream])
  return (
    <aside
      aria-label="미니 모드(보기 전용) 진단"
      style={{
        position: 'fixed', left: 12, bottom: 76, zIndex: 80, width: 300, maxHeight: '70vh', overflowY: 'auto', padding: 10, borderRadius: 12,
        background: 'rgba(16, 12, 32, .82)', color: '#fff', font: '500 11px/1.45 ui-monospace, SFMono-Regular, monospace',
      }}
    >
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        <video ref={preview} muted playsInline aria-hidden="true" style={{ width: 64, height: 80, flex: 'none', borderRadius: 6, background: '#000' }} />
        <div>
          <strong style={{ fontSize: 12 }}>미니 모드 진단 · {stats.source}</strong>
          <div>상태 {stats.status}{stream ? '' : ' · 스트림 없음'}</div>
          <div>그림 {stats.frames} (숨김 {stats.hiddenFrames})</div>
          <div>영상 {stats.videoFrames} · {stats.drawMs}ms</div>

        </div>
      </div>
      {stats.perf && (
        <div style={{ marginTop: 6 }}>
          <div>그리기 {stats.perf.drawFps}/{stats.perf.fps}fps · 표시 {stats.perf.shownFps}fps</div>
          {stats.perf.decodedFps !== null && <div>디코드 {stats.perf.decodedFps}fps · 누락 {stats.perf.droppedFps}fps</div>}
          {stats.perf.mse && (
            <>
              <div>{stats.perf.mse.type}</div>
              <div>
                조각 {stats.perf.mse.pieces}개 · 평균 {stats.perf.mse.pieces ? Math.round(stats.perf.mse.bytes / stats.perf.mse.pieces / 1024) : 0}KB · 간격 {stats.perf.mse.pieceGapMs}ms
              </div>
              <div>
                버퍼 {stats.perf.mse.buffered}s · 지연 {stats.perf.mse.lag}s · 속도 {stats.perf.mse.rate} · 끊김 {stats.perf.mse.stalls} · 점프 {stats.perf.mse.jumps}
              </div>
            </>
          )}
        </div>
      )}
      {stats.lastHidden && (
        <div style={{ marginTop: 6 }}>
          마지막 숨김 {stats.lastHidden.seconds}s → 그림 {stats.lastHidden.frames}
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
