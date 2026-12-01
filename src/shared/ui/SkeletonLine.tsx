import type { CSSProperties } from 'react'
import { cn } from '@/shared/lib/cn'
import './skeleton-text.css'

/**
 * One placeholder bar or block (the shared `.skeleton-line` sweep). `raised`: it sits on a card that already has the
 * panel colour (a block, the onboarding panel), so it takes the lighter surface colour to stay visible.
 */
export function SkeletonLine({ className, style, raised = false }: { className?: string; style?: CSSProperties; raised?: boolean }) {
  return <span aria-hidden="true" className={cn('skeleton-line block rounded-control', raised && 'skeleton-line--raised', className)} style={style} />
}

/**
 * One row of text drawn as a bar, inside the real text element (its font size and line-height decide the row's height,
 * so what is below it starts where it will). `className` sets the width (`w-24`, `w-[6em]`).
 */
export function SkeletonText({ className, raised = false }: { className?: string; raised?: boolean }) {
  return <span aria-hidden="true" className={cn('skeleton-line skeleton-text', raised && 'skeleton-line--raised', className)}>{'\u00a0'}</span>
}
