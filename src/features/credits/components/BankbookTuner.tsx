import { useState } from 'react'
import { cloneMotion, type BankbookMotion } from '../bankbook/bankbook-motion'

/**
 * Development only (use-bankbook-motion.tsx loads it under import.meta.env.DEV): sliders over every value of the
 * bankbook's entry. Changes apply on 「다시 재생」; 「값 복사」 copies the object to paste into BANKBOOK_MOTION.
 */

type Field = { group: keyof BankbookMotion; key: string; label: string; min: number; max: number; step: number }

const FIELDS: readonly Field[] = [
  { group: 'timeline', key: 'cardMs', label: '카드 등장 (ms)', min: 0, max: 1500, step: 10 },
  { group: 'timeline', key: 'bookMs', label: '통장 등장 (ms)', min: 0, max: 2000, step: 10 },
  { group: 'drop', key: 'fromXDeg', label: '시작 회전 X (°)', min: -180, max: 180, step: 1 },
  { group: 'drop', key: 'fromYDeg', label: '시작 회전 Y (°)', min: -180, max: 180, step: 1 },
  { group: 'drop', key: 'fromZDeg', label: '시작 회전 Z (°)', min: -180, max: 180, step: 1 },
  { group: 'drop', key: 'rise', label: '시작 높이', min: 0, max: 6, step: 0.1 },
  { group: 'landing', key: 'xDeg', label: '착지 X (°)', min: -60, max: 60, step: 1 },
  { group: 'landing', key: 'yDeg', label: '착지 Y (°)', min: -60, max: 60, step: 1 },
  { group: 'landing', key: 'zDeg', label: '착지 Z (°)', min: -30, max: 30, step: 1 },
  { group: 'dropSpring', key: 'stiffness', label: '낙하 stiffness', min: 20, max: 600, step: 5 },
  { group: 'dropSpring', key: 'damping', label: '낙하 damping', min: 2, max: 60, step: 0.5 },
  { group: 'open', key: 'angle', label: '열림 각도 (°)', min: 90, max: 200, step: 1 },
  { group: 'open', key: 'peekDeg', label: '올렸을 때 들림 (°)', min: 0, max: 40, step: 1 },
  { group: 'open', key: 'stiffness', label: '열림 stiffness', min: 20, max: 400, step: 5 },
  { group: 'open', key: 'damping', label: '열림 damping', min: 2, max: 60, step: 0.5 },
  { group: 'type', key: 'afterOpenMs', label: '클릭 후 닉네임 (ms)', min: 0, max: 2000, step: 10 },
  { group: 'type', key: 'charMs', label: '글자 간격 (ms)', min: 0, max: 400, step: 5 },
  { group: 'count', key: 'delayMs', label: '카운트 대기 (ms)', min: 0, max: 1500, step: 10 },
  { group: 'count', key: 'durationMs', label: '카운트 길이 (ms)', min: 0, max: 3000, step: 10 },
  { group: 'glass', key: 'blurPx', label: '유리 블러 (px)', min: 0, max: 40, step: 1 },
  { group: 'parallax', key: 'maxDeg', label: '패럴랙스 최대 (°)', min: 0, max: 15, step: 0.5 },
  { group: 'parallax', key: 'follow', label: '패럴랙스 반응', min: 1, max: 20, step: 0.5 },
  { group: 'shader', key: 'speed', label: '그라디언트 속도', min: 0, max: 0.3, step: 0.005 },
]

const read = (motion: BankbookMotion, field: Field) => (motion[field.group] as Record<string, number>)[field.key] ?? 0

export default function BankbookTuner({ motion, onChange, onReplay, onReset }: {
  motion: BankbookMotion
  onChange: (motion: BankbookMotion) => void
  onReplay: () => void
  onReset: () => void
}) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)

  if (!open) {
    return (
      <button type="button" className="bankbook-tuner-toggle" onClick={() => setOpen(true)}>
        통장 모션
      </button>
    )
  }

  const update = (field: Field, value: number) => {
    const next = cloneMotion(motion)
    ;(next[field.group] as Record<string, number>)[field.key] = value
    onChange(next)
  }

  return (
    <aside className="bankbook-tuner" aria-label="통장 모션 조절 (개발용)">
      <div className="bankbook-tuner-head">
        <strong>통장 모션</strong>
        <button type="button" onClick={() => setOpen(false)}>닫기</button>
      </div>
      <div className="bankbook-tuner-fields">
        {FIELDS.map((field) => {
          const id = `bankbook-${field.group}-${field.key}`
          const value = read(motion, field)
          return (
            <label key={id} htmlFor={id} className="bankbook-tuner-field">
              <span>{field.label}</span>
              <output>{value}</output>
              <input
                id={id}
                type="range"
                min={field.min}
                max={field.max}
                step={field.step}
                value={value}
                onChange={(event) => update(field, Number(event.target.value))}
              />
            </label>
          )
        })}
      </div>
      <div className="bankbook-tuner-actions">
        <button type="button" onClick={onReplay}>다시 재생</button>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(JSON.stringify(motion, null, 2)).then(() => setCopied(true))
          }}
        >
          {copied ? '복사됨' : '값 복사'}
        </button>
        <button type="button" onClick={onReset}>기본값</button>
      </div>
    </aside>
  )
}
