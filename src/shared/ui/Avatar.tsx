import { cn } from '@/shared/lib/cn'
import { useDemo } from '@/features/demo/demo-context'
import { AvatarIllustration } from './AvatarIllustration'
import { AvatarImage } from './AvatarImage'
import type { AvatarSettings } from '@/features/demo/types'
import type { ReactNode } from 'react'

type AvatarProps = {
  src?: string
  size?: 'sm' | 'md' | 'lg'
  settings?: AvatarSettings
  className?: string
  children?: ReactNode
}

const sizes = { sm: 'size-7', md: 'size-9', lg: 'size-[68px]' }

/** Decorative: the adjacent text supplies the person's name. */
export function Avatar({ src, size = 'sm', settings, className, children }: AvatarProps) {
  const { state } = useDemo()
  const image = src ?? (settings ? undefined : state.profile.profileImage)
  return (
    <span
      aria-hidden="true"
      className={cn(
        'profile-avatar relative inline-block shrink-0 overflow-hidden rounded-full bg-surface',
        sizes[size],
        className,
      )}
    >
      {children ??
        (image ? (
          // The default illustration until the thumbnail is in (a slow first load showed an empty circle).
          <AvatarImage src={image} className="size-full object-cover object-[50%_35%]" placeholder={<AvatarIllustration settings={settings ?? state.profile.avatar} />} />
        ) : (
          <AvatarIllustration settings={settings ?? state.profile.avatar} />
        ))}
    </span>
  )
}
