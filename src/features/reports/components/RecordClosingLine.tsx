import { StageDialogueBox } from '@/features/mates/components/StageDialogueBox'
import { SpeakingMark } from '@/features/mates/components/CallDialogueBox'
import { HandText } from '@/features/mates/components/HandText'
import { useHandwriting } from '@/features/mates/use-handwriting'
import type { HandwritingId } from '@/features/mates/handwriting'
import { Icon } from '@/shared/ui/Icon'
import type { CapsuleRecordCardProps } from '../capsule-record'

/** One fixed label (the pressed state says whether it plays), also the tooltip of the icon-only button. */
const CLOSING_VOICE_LABEL = '마무리 한마디 듣기'

/**
 * The mate's closing line on the connection record: the dialogue box, with the line in the mate's own handwriting font
 * once it is ready (handwriting.ts). The call's dialogue (CallDialogueBox) never takes it: only what the mate leaves
 * behind on the record is handwriting. While her pre-made voice sounds the name tag says 「말하는 중」, as on the call screen.
 */
export function RecordClosingLine({ name, line, handwriting, voice }: { name: string; line: string; handwriting?: HandwritingId; voice?: CapsuleRecordCardProps['quoteVoice'] }) {
  const { hand, pending } = useHandwriting(handwriting, line)
  const button = voice?.button
  return (
    <>
      <StageDialogueBox name={name} nameExtras={voice?.speaking && <SpeakingMark />} passive data-calm="true" data-hand={hand} data-hand-pending={pending || undefined}>
        <HandText text={line} hand={hand} />
      </StageDialogueBox>
      {button && (
        <button type="button" className="capsule-record-quote-voice" aria-pressed={button.playing} aria-label={CLOSING_VOICE_LABEL} title={CLOSING_VOICE_LABEL} onClick={button.onToggle}>
          <Icon name={button.playing ? 'pause' : 'volume'} size={16} />
        </button>
      )}
    </>
  )
}
