import { Link } from '@tanstack/react-router'

import { WheelRouterMark } from '#/components/wheelrouter-logo'
import { useI18n } from '#/lib/i18n'
import {
  emptyAppsSearch,
  emptyModelSearch,
  emptyProviderSearch,
  emptyRankingSearch,
} from '#/lib/public-route-search'
import './site-footer.css'

export function SiteFooter() {
  const { t, locale } = useI18n()
  const zh = locale.startsWith('zh')

  return (
    <footer className="site-footer" id="site-footer">
      <div className="site-footer-inner">
        <div className="site-footer-brand-column">
          <Link className="site-footer-brand" to="/" aria-label="WheelRouter">
            <WheelRouterMark size={31} />
            <span>WheelRouter</span>
          </Link>
          <p>© {new Date().getFullYear()} WheelRouter</p>
        </div>

        <nav aria-label={zh ? '产品链接' : 'Product links'}>
          <h2>{t('home.footerProduct')}</h2>
          <Link to="/chat">{t('common.chat')}</Link>
          <Link search={emptyRankingSearch} to="/rankings">{t('common.rankings')}</Link>
          <Link to="/benchmarks">{t('common.benchmarks')}</Link>
          <Link search={emptyAppsSearch} to="/apps">{t('common.apps')}</Link>
          <Link to="/ori">Ori</Link>
          <Link to="/discover" search={{ locale }}>{zh ? '发现模型' : 'Discover'}</Link>
          <Link search={emptyModelSearch} to="/models">{t('common.models')}</Link>
          <Link to="/collections" search={{ locale }}>{zh ? '模型合集' : 'Collections'}</Link>
          <Link search={emptyProviderSearch} to="/providers">{t('common.providers')}</Link>
          <Link to="/pricing">{t('common.pricing')}</Link>
          <Link to="/enterprise">{t('common.enterprise')}</Link>
          <Link to="/labs">{t('common.labs')}</Link>
        </nav>

        <nav aria-label={zh ? '公司链接' : 'Company links'}>
          <h2>{t('home.footerCompany')}</h2>
          <Link to="/about">{zh ? '关于我们' : 'About'}</Link>
          <Link to="/blog">{zh ? '博客' : 'Blog'}</Link>
          <Link to="/careers">{zh ? '加入我们' : 'Careers'}</Link>
          <Link to="/brand">{zh ? '品牌与商标' : 'Brand assets'}</Link>
          <Link to="/works-with-wheelrouter">{zh ? '兼容生态' : 'Works with WheelRouter'}</Link>
          <Link to="/trust">{zh ? '信任中心' : 'Trust center'}</Link>
          <Link to="/privacy">{t('authEntry.privacy')}</Link>
          <Link to="/terms">{t('authEntry.terms')}</Link>
          <Link to="/support">{t('common.support')}</Link>
          <Link to="/data">{t('common.data')}</Link>
        </nav>

        <nav aria-label={zh ? '开发者链接' : 'Developer links'}>
          <h2>{zh ? '开发者' : 'Developer'}</h2>
          <Link to="/docs">{zh ? '文档' : 'Documentation'}</Link>
          <Link to="/api-reference">{t('common.apiReference')}</Link>
          <Link to="/developers" search={{ locale }}>{zh ? '开发者平台' : 'Developer platform'}</Link>
          <Link to="/status">{t('common.status')}</Link>
        </nav>

        <nav aria-label={zh ? '联系链接' : 'Connect links'}>
          <h2>{zh ? '联系' : t('home.footerConnect')}</h2>
          <a href="https://github.com/wheelrouter/wheelrouter" rel="noreferrer" target="_blank">GitHub</a>
        </nav>
      </div>
    </footer>
  )
}
