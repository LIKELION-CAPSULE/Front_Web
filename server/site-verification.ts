import type { Plugin } from 'vite'

/** Search console ownership tags, by their build variable (set in the hosting's environment; empty: no tag). */
const VERIFICATIONS = [
  ['VITE_GOOGLE_SITE_VERIFICATION', 'google-site-verification'],
  ['VITE_NAVER_SITE_VERIFICATION', 'naver-site-verification'],
] as const

const escapeAttribute = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** The `<meta>` tags for the variables that are set (pure; the tests import it). */
export function siteVerificationTags(env: Record<string, string | undefined>): string {
  return VERIFICATIONS.flatMap(([variable, name]) => {
    const content = env[variable]?.trim()
    return content ? [`<meta name="${name}" content="${escapeAttribute(content)}" />`] : []
  }).join('\n    ')
}

/** Puts them where index.html has `<!-- site-verification -->` (nothing when no variable is set). */
export function siteVerification(env: Record<string, string | undefined>): Plugin {
  return {
    name: 'capsule-site-verification',
    transformIndexHtml(html) {
      return html.replace('<!-- site-verification -->', siteVerificationTags(env))
    },
  }
}
