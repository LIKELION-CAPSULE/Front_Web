import { useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react'
import { useMedia } from '@/features/media/media-context'
import { deviceErrorMessage } from '@/features/media/device-controller'
import { Button } from '@/shared/ui/Button'
import { FeedbackMessage } from '@/shared/ui/FeedbackMessage'
import { useConnectionPreferences } from '@/features/mates/connection-preferences-context'
import { mateVoiceOn, mateVoicePatch, TALK_OPTIONS } from '@/features/mates/connection-preferences'
import { speechRecognitionFactory } from '@/features/mates/push-to-talk'
import { PIP_UNSUPPORTED } from '@/features/mates/document-pip'
import { miniModeKind } from '@/features/mates/mini-mode'
import { VIDEO_PIP_TEXT } from '@/features/mates/video-pip'
import { CREDIT_PRICING } from '@/features/credits/credit-utils'
import { CREDIT_GATE_COPY, advancedShort, voiceShort } from '@/features/credits/credit-gate'
import { useCreditNotice } from '@/features/credits/use-credit-notice'
import { useCreditDisplay } from '@/features/attendance/use-credit-display'
import { Icon } from '@/shared/ui/Icon'
import { CameraBackgroundPicker } from '@/features/media/components/CameraBackgroundPicker'
import { virtualBackgroundSupported } from '@/features/media/camera-backgrounds'

/**
 * Account settings 「설정」 tab: every item of PRD §7.9 (T-1…T-10), one row each — label on the left, control on the
 * right — in four sections of related items (user request 2026-11-25): 메이트와 대화 (T-1, T-7, T-10), 메이트 음성
 * (T-2…T-4, on since 2026-11-26), 마이크 · 카메라 (T-5, 내 화면 배경, T-8), PIP (T-6, T-9). Values are per-account preferences (connection-preferences.ts,
 * the server copy for the server-owned ones); the device choice is the media controller's.
 */

type Option<T extends string> = { value: T; label: string; /** Tooltip (hover and focus) — what the choice needs while it cannot be had. */ title?: string }

/**
 * Under the voice switch while it is off, one line (user decision 2026-11-29): what turning it on does, and that it
 * opens the two rows it greys out (not said again under each of them).
 */
const VOICE_OFF_HINT = '켜면 메이트가 목소리로 답하고, 볼륨과 속도도 바꿀 수 있어요'

function Segment<T extends string>({ label, value, options, onChange, disabled = false, describedBy }: { label: string; value: T; options: readonly Option<T>[]; onChange: (value: T) => void; disabled?: boolean; describedBy?: string }) {
  return (
    <div className="settings-segment" role="radiogroup" aria-label={label} aria-disabled={disabled || undefined} aria-describedby={describedBy}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          disabled={disabled}
          title={option.title}
          tabIndex={option.value === value ? 0 : -1}
          className="settings-segment-option"
          onClick={() => onChange(option.value)}
          onKeyDown={(event) => {
            const index = options.findIndex((item) => item.value === value)
            const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0
            if (!step) return
            event.preventDefault()
            const next = options[(index + step + options.length) % options.length]!
            onChange(next.value)
            const group = event.currentTarget.parentElement
            requestAnimationFrame(() => group?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus())
          }}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function Switch({ labelledBy, describedBy, checked, onChange, disabled = false, title }: { labelledBy: string; describedBy?: string; checked: boolean; onChange: (value: boolean) => void; disabled?: boolean; title?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      disabled={disabled}
      title={title}
      onClick={() => onChange(!checked)}
      className="connection-settings-switch"
    >
      <span aria-hidden="true" />
    </button>
  )
}

function Row({ id, label, hint, disabled = false, children }: { id: string; label: string; hint?: ReactNode; disabled?: boolean; children: ReactNode }) {
  return (
    <li className="settings-row" data-disabled={disabled || undefined}>
      <div className="settings-row-text">
        <span id={id} className="settings-row-label">
          {label}
        </span>
        {hint && <p id={`${id}-hint`} className="settings-row-hint">{hint}</p>}
      </div>
      <div className="settings-row-control">{children}</div>
    </li>
  )
}

export function ConnectionSettingsPanel() {
  const { devices, selectedDevices, controller, flushFocus } = useMedia()
  const { showPipSpeech, setShowPipSpeech, settings, updateSettings, saveStatus, retrySave } = useConnectionPreferences()
  const [inputs, setInputs] = useState<MediaDeviceInfo[]>([])
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [speechSupported] = useState(() => typeof window !== 'undefined' && speechRecognitionFactory(window) !== null)
  // Without any 미니 모드 (older Firefox, phones) the PIP rows say so once and read (and are) disabled, keeping their
  // values. Safari's 미니 모드(보기 전용) keeps 「말풍선」; its window is sized by dragging, so 「창 크기」 is off there.
  const [pipKind] = useState(() => miniModeKind())
  const pipReady = pipKind !== 'none'
  const pipSizeReady = pipKind === 'document'
  const [backgroundReady] = useState(() => virtualBackgroundSupported())
  const id = useId()
  const voiceOn = mateVoiceOn(settings)
  // Short of credits (user decision 2026-12-02): 메이트 음성 and 고급 모드 are not turned on — a notice says why for ~3 s, and
  // the controls stay pressable with a tooltip that names what is needed. The balance is the header chip's.
  const credits = useCreditDisplay().value
  const creditNotice = useCreditNotice()
  const voiceNeeds = !voiceOn && credits !== null && voiceShort(credits) ? CREDIT_GATE_COPY.voiceTooltip(credits) : undefined
  const advancedNeeds = settings.mode !== 'advanced' && credits !== null && advancedShort(credits) ? CREDIT_GATE_COPY.advancedTooltip(credits) : undefined

  useEffect(() => {
    let current = true
    let revision = 0
    const media = navigator.mediaDevices
    const refresh = async () => {
      const request = ++revision
      try {
        const values = media?.enumerateDevices ? await media.enumerateDevices() : []
        if (current && request === revision) {
          setInputs(values.filter((value) => value.kind === 'videoinput' || value.kind === 'audioinput'))
          setError('')
        }
      } catch (reason) {
        if (current && request === revision) setError(deviceErrorMessage(reason, 'camera'))
      }
    }
    void refresh()
    media?.addEventListener('devicechange', refresh)
    return () => {
      current = false
      media?.removeEventListener('devicechange', refresh)
    }
  }, [attempt, devices.camera.stream, devices.microphone.stream])

  const device = (kind: 'microphone' | 'camera') => {
    const label = kind === 'camera' ? '카메라' : '마이크'
    const choices = inputs.filter((value) => value.kind === (kind === 'camera' ? 'videoinput' : 'audioinput'))
    const selected = selectedDevices[kind]
    return (
      <select
        className="form-input settings-select"
        aria-labelledby={`${id}-${kind}`}
        value={selected}
        onChange={(event) => {
          if (kind === 'camera') flushFocus()
          void controller.select(kind, event.target.value)
        }}
      >
        <option value="">기본</option>
        {selected && !choices.some((value) => value.deviceId === selected) && (
          <option value={selected} disabled>
            {label} 선택
          </option>
        )}
        {choices
          .filter((value) => value.deviceId)
          .map((value, index) => (
            <option key={value.deviceId} value={value.deviceId}>
              {value.label || `${label} ${index + 1}`}
            </option>
          ))}
      </select>
    )
  }

  const section = (key: string, title: ReactNode, children: ReactNode) => (
    <section className="connection-settings-section" aria-labelledby={`${id}-section-${key}`}>
      <h3 id={`${id}-section-${key}`} className="connection-settings-group-title">{title}</h3>
      {children}
    </section>
  )
  return (
    <div className="connection-settings-sections">
      {/* The server copy could not be saved (API 30): quiet, since this browser keeps the choice; 「다시 저장」 sends it.
          At the top, so it shows without scrolling. */}
      {saveStatus === 'error' && (
        <p className="connection-settings-save-error" role="status">
          설정을 계정에 저장하지 못했어요. 이 브라우저에는 저장돼 있어요.
          {retrySave && <button type="button" className="connection-settings-save-retry" onClick={retrySave}>다시 저장</button>}
        </p>
      )}
      {section('talk', '메이트와 대화', (
        <ul className="settings-rows">
          {/* T-1 */}
          <Row id={`${id}-talk`} label="말 걸기 빈도" hint={TALK_OPTIONS.find((option) => option.value === settings.talk)?.description}>
            <Segment label="말 걸기 빈도" value={settings.talk} onChange={(talk) => updateSettings({ talk })} options={TALK_OPTIONS} />
          </Row>
          {/* T-7 */}
          <Row id={`${id}-mode`} label="대화 모드">
            <Segment label="대화 모드" value={settings.mode} describedBy={advancedNeeds ? `${id}-mode-needs` : undefined}
              onChange={(mode) => {
                if (mode === 'advanced' && credits !== null && advancedShort(credits)) { creditNotice.show(CREDIT_GATE_COPY.advancedRefused); return }
                updateSettings({ mode })
              }}
              options={[{ value: 'basic', label: '기본 · 크레딧 없음' }, { value: 'advanced', label: `고급 · 1턴 ${CREDIT_PRICING.advanced}`, title: advancedNeeds }]} />
            {advancedNeeds && <span id={`${id}-mode-needs`} className="sr-only">{advancedNeeds}</span>}
          </Row>
          {/* T-10: how the mate looks at you, beside how she talks (one item would not make a section of its own). */}
          <Row id={`${id}-gaze`} label="시선 따라오기" hint="카메라를 꺼도 메이트가 마우스를 따라봐요">
            <Switch labelledBy={`${id}-gaze`} describedBy={`${id}-gaze-hint`} checked={settings.gaze} onChange={(gaze) => updateSettings({ gaze })} />
          </Row>
        </ul>
      ))}
      {/* T-2…T-4: the mate's voice. Off until the user turns it on (here or the call dock's button: the same value,
          connection-preferences.ts `mateVoiceOn`). On: replies and reaction lines come with her voice (20 credits a
          reply; text only when credits are short). The volume is played here; the speed is the server's TTS speed. */}
      {section('voice', '메이트 음성', (
        <ul className="settings-rows">
          {/* T-2: the cost shows before turning it on too (UX review 7-1), with the credit coin (gold, exception 2).
              The rows say only 「사용」 「볼륨」 「속도」 under the section's 「메이트 음성」 (user decision 2026-11-29); the
              controls are still named in full for screen readers (the section title + the row). */}
          <Row id={`${id}-voice`} label="사용"
            hint={<span className="settings-hint-line">
              <span className="settings-credit-cost"><Icon name="coin" size={13} className="credit-coin" /><span>답장마다 음성 {CREDIT_PRICING.voice} 크레딧</span></span>
              <span>{voiceOn ? '크레딧이 모자라면 글로만 답해요' : <span id={`${id}-voice-off`}>{VOICE_OFF_HINT}</span>}</span>
            </span>}>
            <Switch labelledBy={`${id}-section-voice ${id}-voice`} describedBy={voiceNeeds ? `${id}-voice-hint ${id}-voice-needs` : `${id}-voice-hint`} checked={voiceOn} title={voiceNeeds}
              onChange={(on) => {
                if (on && credits !== null && voiceShort(credits)) { creditNotice.show(CREDIT_GATE_COPY.voiceRefused); return }
                updateSettings(mateVoicePatch(on))
              }} />
            {voiceNeeds && <span id={`${id}-voice-needs`} className="sr-only">{voiceNeeds}</span>}
          </Row>
          {/* T-3 · T-4 only matter while the voice is on: off, they read (and are) disabled and keep their values; the
              switch's hint says why, once. Greyed only: nothing lies over them. */}
          <Row id={`${id}-volume`} label="볼륨" disabled={!voiceOn}>
            <div className="settings-slider">
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={settings.volume}
                disabled={!voiceOn}
                aria-labelledby={`${id}-section-voice ${id}-volume`}
                aria-describedby={voiceOn ? undefined : `${id}-voice-off`}
                aria-valuetext={`${settings.volume}%`}
                style={{ '--value': `${settings.volume}%` } as CSSProperties}
                onChange={(event) => updateSettings({ volume: Number(event.target.value) })}
              />
              <output className="settings-slider-value" aria-hidden="true">{settings.volume}%</output>
            </div>
          </Row>
          <Row id={`${id}-speed`} label="속도" disabled={!voiceOn}>
            <Segment label="음성 속도" value={settings.speed} onChange={(speed) => updateSettings({ speed })} disabled={!voiceOn}
              describedBy={voiceOn ? undefined : `${id}-voice-off`}
              options={[{ value: 'slow', label: '느리게' }, { value: 'normal', label: '보통' }, { value: 'fast', label: '빠르게' }]} />
          </Row>
        </ul>
      ))}
      {section('devices', '마이크 · 카메라', (
        <ul className="settings-rows">
          {/* T-5 */}
          <Row id={`${id}-microphone`} label="마이크">
            {device('microphone')}
          </Row>
          <Row id={`${id}-camera`} label="카메라">
            {device('camera')}
          </Row>
          {/* The call screen's 「나」 tile with the camera on (2026-12-01): as it is or with a virtual background, made
              on this device only — the camera notice's 「영상은 이 기기 안에서만」 still holds. */}
          <Row id={`${id}-self-view`} label="내 화면 배경" hint={backgroundReady ? undefined : '이 브라우저에서는 배경을 바꿀 수 없어요'}>
            <CameraBackgroundPicker labelledBy={`${id}-self-view`} describedBy={backgroundReady ? undefined : `${id}-self-view-hint`} value={settings.cameraBackground}
              onChange={(cameraBackground) => updateSettings({ cameraBackground })} backgroundsDisabled={!backgroundReady} />
          </Row>
          {(devices.microphone.error || devices.camera.error || error) && (
            <li className="settings-row-feedback">
              {devices.microphone.error && <FeedbackMessage tone="error">{devices.microphone.error}</FeedbackMessage>}
              {devices.camera.error && <FeedbackMessage tone="error">{devices.camera.error}</FeedbackMessage>}
              {error && (
                <>
                  <FeedbackMessage tone="error">{error}</FeedbackMessage>
                  <Button className="mt-3" variant="secondary" size="sm" onClick={() => setAttempt((value) => value + 1)}>다시 시도</Button>
                </>
              )}
            </li>
          )}
          {/* T-8 */}
          <Row
            id={`${id}-hold`}
            label="스페이스 누른 채 말하기"
            hint={speechSupported ? '연결 화면 · 미니 모드 창에서 사용해요' : '이 브라우저는 음성 입력을 지원하지 않아요. Chrome이나 Edge를 써 주세요'}
          >
            <Switch labelledBy={`${id}-hold`} describedBy={`${id}-hold-hint`} checked={settings.holdToTalk} onChange={(holdToTalk) => updateSettings({ holdToTalk })} />
          </Row>
        </ul>
      ))}
      {section('pip', '미니 모드', (
        <>
          {!pipReady && <p id={`${id}-pip-unsupported`} className="connection-settings-note">{PIP_UNSUPPORTED}</p>}
          {pipKind === 'video' && (
            <p id={`${id}-pip-unsupported`} className="connection-settings-note">
              Safari에서는 {VIDEO_PIP_TEXT.label}로 열려요. {VIDEO_PIP_TEXT.hint}. 창 크기는 창 모서리를 끌어 바꿔요.
            </p>
          )}
          <ul className="settings-rows">
            {/* T-6 · T-9: 「말풍선」 「창 크기」 under the section's 「미니 모드」 (user decision 2026-11-29), named in full for
                screen readers. */}
            <Row id={`${id}-pip-speech`} label="말풍선" disabled={!pipReady}>
              <Switch labelledBy={`${id}-section-pip ${id}-pip-speech`} describedBy={pipReady ? undefined : `${id}-pip-unsupported`}
                checked={showPipSpeech} onChange={setShowPipSpeech} disabled={!pipReady} />
            </Row>
            <Row id={`${id}-pip-size`} label="창 크기" disabled={!pipSizeReady}>
              <Segment label="미니 모드 창 크기" value={settings.pipSize} onChange={(pipSize) => updateSettings({ pipSize })} disabled={!pipSizeReady}
                describedBy={pipSizeReady ? undefined : `${id}-pip-unsupported`}
                options={[{ value: 'small', label: '작게' }, { value: 'normal', label: '보통' }, { value: 'large', label: '크게' }]} />
            </Row>
          </ul>
        </>
      ))}
      {/* Short of credits: why the switch or the mode did not change, for ~3 s; stays in view while the tab scrolls. */}
      {creditNotice.notice && (
        <p key={creditNotice.notice.key} className="connection-settings-credit-notice" role="status">
          <Icon name="coin" size={14} className="credit-coin" />
          {creditNotice.notice.text}
        </p>
      )}
    </div>
  )
}
