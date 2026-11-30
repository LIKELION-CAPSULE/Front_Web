import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { siteVerificationTags } from '../server/site-verification.ts'

test('site verification: a tag only for a set variable, attribute-escaped', () => {
  assert.equal(siteVerificationTags({}), '')
  assert.equal(siteVerificationTags({ VITE_GOOGLE_SITE_VERIFICATION: '  ' }), '')
  assert.equal(siteVerificationTags({ VITE_GOOGLE_SITE_VERIFICATION: 'abc' }), '<meta name="google-site-verification" content="abc" />')
  assert.match(siteVerificationTags({ VITE_GOOGLE_SITE_VERIFICATION: 'a', VITE_NAVER_SITE_VERIFICATION: 'b"<' }), /naver-site-verification" content="b&quot;&lt;"/)
})

test('index.html: one canonical (the OG url), a small WebSite JSON-LD, the verification marker', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  assert.equal(html.match(/rel="canonical"/g)?.length, 1)
  assert.match(html, /<link rel="canonical" href="https:\/\/capsule\.ai\.kr\/" \/>/)
  assert.match(html, /property="og:url" content="https:\/\/capsule\.ai\.kr\/"/)
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(.+?)<\/script>/)![1]!)
  assert.deepEqual([ld['@type'], ld.url, ld.name], ['WebSite', 'https://capsule.ai.kr/', '캡슐 CAPSULE'])
  assert.deepEqual(ld.alternateName, ['CAPSULE', '캡슐 AI', 'CAPSULE AI'])
  assert.ok(html.includes('<!-- site-verification -->'))
})
