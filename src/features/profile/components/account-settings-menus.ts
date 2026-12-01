import type { IconName } from '@/shared/ui/Icon'

/** The account settings' menu (the dialog's tabs, and the loading skeleton's placeholders for them). */
export const ACCOUNT_SETTINGS_MENUS = [
  { id: 'profile', label: '프로필', icon: 'user' },
  { id: 'settings', label: '설정', icon: 'sliders' },
  { id: 'security', label: '보안', icon: 'lock' },
  { id: 'terms', label: '약관', icon: 'info' },
] as const satisfies readonly { id: string; label: string; icon: IconName }[]

export type AccountView = (typeof ACCOUNT_SETTINGS_MENUS)[number]['id']
