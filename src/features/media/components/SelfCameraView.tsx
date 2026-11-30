import { useEffect, useRef } from 'react'
import type { CameraBackgroundId } from '../camera-backgrounds'
import { useVirtualBackground } from '../use-virtual-background'

/**
 * The user's own camera as the call screen's 「나」 tile shows it: as it is, or with the chosen virtual background.
 * Mirroring is display-only and left to the parent's CSS. While a background is being prepared the camera shows
 * blurred, never the plain room.
 */
export function SelfCameraView({ stream, background, label, onFallback }: {
  stream: MediaStream
  background: CameraBackgroundId
  label: string
  /** A background could not run (load failure, crash or too slow): the caller switches back to the plain camera. */
  onFallback: () => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const state = useVirtualBackground({ videoRef, canvasRef, stream, background, onFallback })

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.srcObject = stream
    void video.play().catch(() => { /* Muted inline video; the camera button retries. */ })
    return () => {
      video.pause()
      video.srcObject = null
      // The shared stream also feeds face detection; changing the view never stops its tracks.
    }
  }, [stream])

  return (
    <div className="self-camera" data-background={state}>
      <video ref={videoRef} muted autoPlay playsInline disablePictureInPicture aria-label={label} />
      {background !== 'none' && <canvas ref={canvasRef} aria-hidden="true" />}
    </div>
  )
}
