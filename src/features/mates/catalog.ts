import type { HomeResponse } from '../../shared/api/types.ts'
import type { HandwritingId } from './handwriting.ts'
import { MATES, mateConfig } from './mate-registry.ts'

/**
 * `all`: 전연령. `adult`: 성인(server `ADULT`). `15`: 15세 이용가 (front-end only, no server value). Both launch mates are
 * `all` (서도현 moved from 15 to 전연령, user decision 2026-11-25); the server's value (11 · 31 `ageRating`) is kept when
 * it sends one. No screen shows the rating (user decision 2026-12-01, sign-up is 14+); the data stays for later use.
 */
export type MateAgeRating = 'all' | 'adult' | '15'

export type MateProfile = {
  id: string
  name: string
  /** One-line introduction (home card, detail tagline). */
  introduction: string
  description: string
  /** The user's role in the mate's world (detail 「내 역할」). */
  role: string
  /** Starting situation (detail). */
  intro: string
  /** The mate's first line (detail; the local mock's connection greeting). Front-end copy only; the persona's prompt stays on the server. */
  firstLine?: string
  farewellLine?: string
  tags: readonly string[]
  ageRating: MateAgeRating
  /** Home card: relationship style and a one-line introduction (no tagline: the introduction). */
  relationTag?: string
  tagline?: string
  /**
   * The call header's short relation line next to her name (about 10 characters, 2026-11-28). Front-end copy: the
   * server's 31 `oneLiner` is the long introduction, `world` the setting text and `myRole` the user's own role, so
   * none of them says in a few words who she is to the user.
   */
  callTag?: string
  /**
   * The handwriting font of this mate's own words (the connection record's closing line, 내 기록's line, the capsule
   * card's line; handwriting.ts). None: the normal font. Front-end only, chosen per mate (user decision 2026-12-01).
   */
  handwriting?: HandwritingId
}

/** 11 · 31 · 48 `ageRating` → the front-end rating; unknown values are left out (the catalogue's stays). */
export function serverAgeRating(value: unknown): MateAgeRating | undefined {
  return value === 'ALL' ? 'all' : value === 'ADULT' ? 'adult' : undefined
}

/**
 * The launch mates' display profiles, in catalogue order: read from the registry (mate-registry.ts, the one place a mate
 * is added). The system prompt, world and keyword book of each persona live on the server; only display copy is here.
 */
export const launchMates: readonly MateProfile[] = MATES.map(({ id, profile }) => ({ id, ...profile }))

/** The handwriting font of a catalogue mate (unknown ids and mates without one: undefined → the normal font). */
export function mateHandwriting(id: string | undefined): HandwritingId | undefined {
  return mateProfile(id)?.handwriting
}

/** The launch profile of a mate id (unknown ids: undefined). */
export function mateProfile(id: string | undefined): MateProfile | undefined {
  return id ? launchMates.find(profile => profile.id === id) : undefined
}

export type AvailableMate = MateProfile & {
  /**
   * The server mate id (11 `mates[].id` = character id = 16 `mateId`). The app still keys rooms and characters
   * separately, so both carry the same value since 11-25.
   */
  roomId: string
  characterId: string
  image?: string
  /** 11 `comingSoon`: shown, but 16 refuses it (409 `MATE_COMING_SOON`). */
  comingSoon?: boolean
}

// Display mapping of server names to the front-end catalogue (user decisions 2026-11-22 · 2026-11-25): the registry's
// `serverNames`. Server IDs, model URLs and source responses keep their original identity. Only these names map: legacy
// non-launch test mates (such as 「말포이」, production id 1) map to no launch mate.
const normalizedName = (name: string | undefined) => name?.replace(/\s+/g, '').toLocaleLowerCase('ko-KR')
const namesOf = (profile: MateProfile) => mateConfig(profile.id)?.serverNames ?? [profile.name]

/** The launch mates a server id is matched against: /home's card id, plus every server id one persona owns (37). */
export type LaunchMateIds = { id: string; characterId: string; serverIds?: readonly number[] }

/**
 * THE mapping of a server mate to a launch catalogue id (every screen goes through it: 내 메이트, 내 기록, 연결 기록,
 * colours). In order: a catalogue id itself ('chaerin'), the server id of a given launch mate (/home card id or one of
 * its 37 server ids), then the server name (the registry's `serverNames`). Anything else — a non-launch server mate
 * such as the legacy test mate 「말포이」 — is undefined: callers drop it and never fall back to 채린.
 */
export function launchMateId(server: { id?: string | number | null; name?: string | null }, mates: readonly LaunchMateIds[] = []): string | undefined {
  const id = server.id === undefined || server.id === null ? '' : String(server.id).trim()
  if (id && mateProfile(id)) return id
  if (id) {
    const byId = mates.find(mate => mate.characterId === id || (mate.serverIds ?? []).some(value => String(value) === id))
    if (byId && mateProfile(byId.id)) return byId.id
  }
  const normalized = normalizedName(server.name ?? undefined)
  if (!normalized) return undefined
  return launchMates.find(profile => namesOf(profile).some(value => normalizedName(value) === normalized))?.id
}

/** The launch profile a server name maps to (`launchMateId`); non-launch names: undefined. */
export function mateProfileByName(name: string | undefined) {
  return mateProfile(launchMateId({ name }))
}

const validId = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0

/**
 * The launch mates found in 11 `/home` `mates[]`, in catalogue order. Each profile takes the server mates that
 * `launchMateId` maps to it, preferring its own name (서도현 before 서진); among those an open one wins over a
 * coming-soon one, then the server order (서진 id 2 before id 3). Non-launch server entries are ignored, and the list is
 * never supplemented with demo mates.
 */
export function availableMates(home: HomeResponse | null): AvailableMate[] {
  const result: AvailableMate[] = []
  const cards = (home?.mates ?? []).filter(card => validId(card.id) && card.name)
  for (const profile of launchMates) {
    const rank = (name: string | undefined) => namesOf(profile).findIndex(value => normalizedName(value) === normalizedName(name))
    const mine = cards.filter(card => launchMateId({ name: card.name }) === profile.id)
    const best = Math.min(...mine.map(card => rank(card.name)))
    const matches = mine.filter(card => rank(card.name) === best)
    const card = matches.find(value => !value.comingSoon) ?? matches[0]
    if (!card) continue
    result.push({
      ...profile,
      roomId: String(card.id),
      characterId: String(card.id),
      ...(card.cardImageUrl ? { image: card.cardImageUrl } : {}),
      ...(card.comingSoon ? { comingSoon: true } : {}),
      ...(serverAgeRating(card.ageRating) ? { ageRating: serverAgeRating(card.ageRating)! } : {}),
    })
  }
  return result
}

export function mateByName(name: string | undefined, mates: readonly AvailableMate[]) {
  const profile = mateProfileByName(name)
  return profile ? mates.find(mate => mate.id === profile.id) : undefined
}

/** Accept catalogue links and server IDs without falling through to the most recent mate. */
export function selectedCatalogMate(id: string | null, mates: readonly AvailableMate[]) {
  return mates.find(mate => mate.id === id || mate.characterId === id || mate.roomId === id)
    ?? mateByName(id ?? undefined, mates)
}

/** The mate with the coming-soon state a page decided (31 over the /home card), for the connect action. */
export function withComingSoon(mate: AvailableMate, comingSoon: boolean): AvailableMate {
  return Boolean(mate.comingSoon) === comingSoon ? mate : { ...mate, comingSoon }
}

export const MATE_COMING_SOON_MESSAGE = '아직 준비 중인 메이트예요.'
/** Why connecting cannot start (said on screen, not silently ignored), or null. */
export const connectBlockedMessage = (mate: Pick<AvailableMate, 'comingSoon'>) => (mate.comingSoon ? MATE_COMING_SOON_MESSAGE : null)
