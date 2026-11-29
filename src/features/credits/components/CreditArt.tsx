import wallet from '@/assets/credits/credit-wallet.webp'
import capsule from '@/assets/credits/credit-capsule.webp'

/**
 * Decorative art for 내 크레딧 (src/assets/credits/README.md). aria-hidden: the numbers beside it carry the meaning.
 */

/**
 * The front panel of the wallet, in % of the wallet picture (682×773): everything below the pocket's front lip. Drawn
 * again over the capsule so the capsule's lower half sits inside the pocket. Change it with the picture.
 */
const WALLET_FRONT = 'polygon(0% 7.8%, 4.4% 8%, 11.7% 10.4%, 22% 12.7%, 29.3% 14%, 38.1% 15.3%, 46.9% 16%, 55.7% 16.6%, 64.5% 17%, 73.3% 17.3%, 79.9% 18.1%, 84.3% 19.2%, 100% 19.2%, 100% 100%, 0% 100%)'

/**
 * The balance art: the wallet with the service's capsule (the canonical 3D capsule, open, the same still the mate page
 * uses at another angle) standing in its pocket, two orbit rings behind. No coins and no sparkles (2026-11-29 request).
 */
export function CreditHeroArt() {
  return (
    <div className="credit-hero-art" aria-hidden="true">
      <span className="credit-hero-glow" />
      <svg className="credit-hero-orbits" viewBox="0 0 400 240" preserveAspectRatio="none">
        <ellipse className="credit-hero-orbit credit-hero-orbit--a" cx="200" cy="120" rx="190" ry="62" />
        <ellipse className="credit-hero-orbit credit-hero-orbit--b" cx="200" cy="120" rx="150" ry="44" />
      </svg>
      <div className="credit-wallet">
        <img className="credit-wallet-back" src={wallet} width={682} height={773} alt="" draggable={false} />
        <img className="credit-wallet-capsule" src={capsule} width={440} height={560} alt="" draggable={false} />
        <img className="credit-wallet-front" src={wallet} width={682} height={773} alt="" draggable={false} style={{ clipPath: WALLET_FRONT }} />
      </div>
    </div>
  )
}

/** The 「크레딧 지갑」 badge's wallet, an outline icon like the rest of the page's icons. */
export function WalletIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
      <path d="M21 11h-5a2 2 0 0 0 0 4h5a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1z" />
    </svg>
  )
}
