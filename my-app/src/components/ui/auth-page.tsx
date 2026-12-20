import type * as React from 'react'
import { ChevronLeftIcon, Check, Moon, Sun } from 'lucide-react'

import { BrandMark } from '../../components'
import { useTheme } from '../../theme'
import { useI18n } from '../../i18n'
import { Button } from './button'

/**
 * Editorial split auth layout: framed Kinfolk/MUJI still-life photography with
 * a live-style receipt extraction specimen on the left, paired with a calm
 * warm-monochrome sign-in column on the right.
 */
export function AuthPage({ children, onBack }: { children: React.ReactNode; onBack?: () => void }) {
  const { isDark, toggle: toggleTheme } = useTheme()
  const { lang, toggleLang, t } = useI18n()
  return (
    <main className="auth-split-page">
      {/* Left: Framed Editorial Showcase */}
      <section className="auth-stage" aria-label="Koban overview">
        <div className="auth-stage-frame">
          <img
            src="/login-editorial.jpg"
            alt="Sculptural ceramic piggy bank, folded paper receipt, and black pen on warm stone desk"
            className="auth-stage-photo"
          />
          <div className="auth-stage-scrim" aria-hidden="true" />

          <div className="auth-stage-top">
            <span className="auth-stage-brand">
              <BrandMark />
              <span>Koban</span>
            </span>
            <span className="auth-stage-tag">LOCAL OCR · TH</span>
          </div>

          <div className="auth-stage-bottom">
            <div className="auth-slip-specimen" aria-hidden="true">
              <div className="auth-slip-head">
                <span className="auth-slip-bank">
                  <i />
                  SCB EASY · BOT QR
                </span>
                <span className="auth-slip-verified">
                  <Check size={11} strokeWidth={2.2} />
                  Extracted
                </span>
              </div>
              <div className="auth-slip-body">
                <div>
                  <strong>Matcha latte</strong>
                  <span>20 Dec 2026 · Food &amp; drinks</span>
                </div>
                <span className="auth-slip-amount">−฿80.00</span>
              </div>
            </div>

            <h2 className="auth-stage-headline">
              {t('loginHeroHeadline1')}
              <br />
              {t('loginHeroHeadline2')}
            </h2>

            <dl className="auth-stage-specs">
              <div>
                <dt>{t('specBanks')}</dt>
                <dd>{t('specBanksVal')}</dd>
              </div>
              <div>
                <dt>{t('specEngine')}</dt>
                <dd>{t('specEngineVal')}</dd>
              </div>
              <div>
                <dt>{t('specPrivacy')}</dt>
                <dd>{t('specPrivacyVal')}</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* Right: Calm Form Column */}
      <section className="auth-panel">
        <div className="auth-theme-toggle">
          <button
            type="button"
            className="lang-toggle"
            aria-label={lang === 'th' ? 'Switch language to English' : 'เปลี่ยนเป็นภาษาไทย'}
            onClick={toggleLang}
          >
            {lang === 'th' ? 'EN' : 'TH'}
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Light mode' : 'Dark mode'}
            onClick={toggleTheme}
          >
            {isDark ? <Sun size={17} strokeWidth={1.75} /> : <Moon size={16} strokeWidth={1.75} />}
          </button>
        </div>

        {onBack && (
          <Button type="button" variant="ghost" className="auth-minimal-back" onClick={onBack}>
            <ChevronLeftIcon className="me-1.5 size-4" strokeWidth={1.75} />
            Back to sign in
          </Button>
        )}

        <div className="auth-panel-inner">
          {/* Mobile editorial banner */}
          <div className="auth-mobile-banner">
            <img
              src="/login-editorial.jpg"
              alt=""
              aria-hidden="true"
              className="auth-mobile-banner-photo"
            />
            <div className="auth-mobile-banner-scrim" aria-hidden="true" />
            <div className="auth-mobile-banner-top">
              <span className="auth-stage-brand">
                <BrandMark />
                <span>Koban</span>
              </span>
              <div className="auth-mobile-banner-controls">
                <button
                  type="button"
                  className="auth-mobile-theme-btn auth-mobile-lang-btn"
                  aria-label={lang === 'th' ? 'Switch language to English' : 'เปลี่ยนเป็นภาษาไทย'}
                  onClick={toggleLang}
                >
                  {lang === 'th' ? 'EN' : 'TH'}
                </button>
                <button
                  type="button"
                  className="auth-mobile-theme-btn"
                  aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                  onClick={toggleTheme}
                >
                  {isDark ? <Sun size={16} strokeWidth={1.75} /> : <Moon size={15} strokeWidth={1.75} />}
                </button>
              </div>
            </div>
            <div className="auth-mobile-banner-copy">
              <p>
                {t('loginHeroHeadline1')} {t('loginHeroHeadline2')}
              </p>
            </div>
          </div>

          <div className="auth-panel-brand">
            <span className="brand">
              <BrandMark />
              <span>Koban</span>
            </span>
          </div>

          <div className="auth-form-sheet space-y-5">{children}</div>

          <p className="auth-panel-foot">{t('authFoot')}</p>
        </div>
      </section>
    </main>
  )
}

export function AuthSeparator({ label = 'or' }: { label?: string }) {
  return (
    <div className="flex w-full items-center justify-center">
      <div className="h-px w-full bg-border" />
      <span className="px-3 text-xs whitespace-nowrap text-muted-foreground">{label}</span>
      <div className="h-px w-full bg-border" />
    </div>
  )
}

export default AuthPage
