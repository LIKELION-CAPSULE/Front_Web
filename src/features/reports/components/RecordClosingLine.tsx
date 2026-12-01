import { StageDialogueBox } from '@/features/mates/components/StageDialogueBox'
import { HandText } from '@/features/mates/components/HandText'
import { useHandwriting } from '@/features/mates/use-handwriting'
import type { HandwritingId } from '@/features/mates/handwriting'

/**
 * The mate's closing line on the connection record: the dialogue box, with the line in the mate's own handwriting font
 * once it is ready (handwriting.ts). The call's dialogue (CallDialogueBox) never takes it: only what the mate leaves
 * behind on the record is handwriting.
 */
export function RecordClosingLine({ name, line, handwriting }: { name: string; line: string; handwriting?: HandwritingId }) {
  const { hand, pending } = useHandwriting(handwriting, line)
  return (
    <StageDialogueBox name={name} passive data-calm="true" data-hand={hand} data-hand-pending={pending || undefined}>
      <HandText text={line} hand={hand} />
    </StageDialogueBox>
  )
}
