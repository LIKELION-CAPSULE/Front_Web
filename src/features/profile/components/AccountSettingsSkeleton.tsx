import { SkeletonLine, SkeletonText } from '@/shared/ui/SkeletonLine'
import { ACCOUNT_SETTINGS_MENUS } from './account-settings-menus'
import { useLowHeight } from './use-low-height'
import './account-settings.css'

/**
 * The account settings dialog's layout while its code loads (HeaderAccount's Suspense fallback), on the dialog's own
 * classes inside its `.account-settings-window`: the sidebar (the avatar and name, the four tabs, 「로그아웃」 at the
 * bottom) and the open tab — the profile (the avatar's stage and the form panel) or the settings rows — so the
 * dialog does not change shape when the real one replaces it.
 */
export function AccountSettingsSkeleton({ view }: { view: 'profile' | 'settings' }) {
  const lowHeight = useLowHeight()
  return (
    <div className="account-settings-layout" aria-hidden="true" inert>
      <aside className="account-settings-sidebar">
        <div className="account-settings-identity">
          <SkeletonLine className="account-settings-avatar rounded-full" />
          <p className="account-settings-name"><SkeletonText className="w-24" /></p>
        </div>
        <hr className="account-settings-divider" />
        <div className="account-settings-menu">
          {ACCOUNT_SETTINGS_MENUS.map(menu => (
            <div key={menu.id} className="account-settings-tab" data-account-view={menu.id}>
              <SkeletonLine className="size-[18px] shrink-0 rounded-full" />
              <SkeletonText className="w-12" />
            </div>
          ))}
        </div>
        <div className="account-settings-footer"><SkeletonLine className="account-settings-logout h-11" /></div>
      </aside>
      <div className="account-settings-content">
        {view === 'profile' ? (
          <section className="account-settings-panel account-settings-panel--profile">
            <section className="profile-editor" data-rail={lowHeight ? 'row' : 'arc'}>
              <div className="profile-editor-scroll">
                <div className="profile-editor-form">
                  <div className="profile-editor-stage"><div className="account-skeleton-stage"><SkeletonLine className="account-skeleton-avatar" /></div></div>
                  <div className="profile-editor-side">
                    <div className="profile-editor-panel">
                      <div className="profile-editor-panel-scroll">
                        <h2 className="profile-editor-title"><SkeletonText className="w-24" /></h2>
                        <div className="block"><div className="block"><span className="field-label"><SkeletonText className="w-16" /></span><SkeletonLine className="account-skeleton-input" /></div></div>
                        <div className="profile-editor-extra">
                          <div className="block"><div className="block"><span className="field-label"><SkeletonText className="w-20" /></span><SkeletonLine className="account-skeleton-input" /></div></div>
                          <p className="profile-editor-hint profile-editor-hint--count"><SkeletonText className="w-32" /></p>
                        </div>
                        <SkeletonLine className="account-skeleton-save" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          </section>
        ) : (
          <div className="account-settings-main">
            <h2 className="account-settings-title account-settings-main-title"><SkeletonText className="w-16" /></h2>
            <div className="account-settings-main-scroll">
              {[3, 3].map((rows, section) => (
                <section key={section} className="connection-settings-section">
                  <h3 className="connection-settings-group-title"><SkeletonText className="w-24" /></h3>
                  <ul className="settings-rows">
                    {Array.from({ length: rows }, (_, row) => (
                      <li key={row} className="settings-row">
                        <div className="settings-row-text">
                          <span className="settings-row-label account-skeleton-ghost"><span className="invisible">설정 이름</span><SkeletonText className="w-28" /></span>
                          <p className="settings-row-hint"><SkeletonText className="w-48" /></p>
                        </div>
                        <div className="settings-row-control"><SkeletonLine className="h-8 w-24 rounded-full" /></div>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/** The 약관 tab's rows while the list loads: the real rows (label · 필수/선택 line · 「보기」) as bars. */
export function AccountTermsSkeleton() {
  return (
    <ul className="settings-rows" aria-hidden="true">
      {[0, 1, 2, 3].map(index => (
        <li key={index} className="settings-row settings-row--link">
          <div className="settings-row-text">
            <span className="settings-row-label account-skeleton-ghost"><span className="invisible">이용약관</span><SkeletonText className="w-40" /></span>
            <p className="settings-row-hint"><SkeletonText className="w-10" /></p>
          </div>
          <div className="settings-row-control"><SkeletonLine className="h-10 w-14" /></div>
        </li>
      ))}
    </ul>
  )
}
