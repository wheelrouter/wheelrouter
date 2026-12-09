import { Link } from '@tanstack/react-router'
import { useI18n } from '#/lib/i18n'
import { listOpenRouterProviders } from '#/lib/ai/providers'
import { getLegalDocument, legalVersion, type LegalDocumentId } from '#/lib/legal-content'
import './legal-page.css'

export function LegalPage({ documentId }: { documentId: LegalDocumentId }) {
  const { t, locale } = useI18n()
  const document = getLegalDocument(documentId, locale)
  return <main className="legal-page-shell">
    <article className="legal-page">
      <header className="legal-page-header">
        <h1>{document.title}</h1>
      </header>
      <p className="legal-page-updated"><em>{t('legal.updated')} <time dateTime={legalVersion}>{legalVersion}</time></em></p>
      <p className="legal-page-intro">{document.intro}</p>
      {document.sections.map(section => <section id={section.id} key={section.id}>
        <h2><a href={`#${section.id}`}>{section.title}</a></h2>
        {section.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
      </section>)}
      {documentId === 'models' && <div className="legal-provider-table"><table>
        <caption>{t('legal.providerPolicies')}</caption>
        <thead><tr><th scope="col">{t('legal.provider')}</th><th scope="col">{t('authEntry.terms')}</th><th scope="col">{t('authEntry.privacy')}</th></tr></thead>
        <tbody>{listOpenRouterProviders().data.map(provider => <tr key={provider.slug}>
          <th scope="row">{provider.name}</th>
          <td>{provider.terms_of_service_url ? <a href={provider.terms_of_service_url} target="_blank" rel="noopener noreferrer">{t('legal.readTerms')}</a> : t('legal.checkProvider')}</td>
          <td>{provider.privacy_policy_url ? <a href={provider.privacy_policy_url} target="_blank" rel="noopener noreferrer">{t('legal.readPrivacy')}</a> : t('legal.checkProvider')}</td>
        </tr>)}</tbody>
      </table></div>}
      <div className="legal-page-contact"><h2>{t('legal.questions')}</h2><p>{t('legal.supportBody')} <Link to="/support">{t('common.support')}</Link></p></div>
      <nav className="legal-page-footer-nav" aria-label={t('legal.documents')}>
        <Link to="/terms" aria-current={documentId === 'terms' ? 'page' : undefined}>{t('authEntry.terms')}</Link>
        <Link to="/privacy" aria-current={documentId === 'privacy' ? 'page' : undefined}>{t('authEntry.privacy')}</Link>
        <Link to="/model-terms" aria-current={documentId === 'models' ? 'page' : undefined}>{t('authEntry.models')}</Link>
      </nav>
    </article>
  </main>
}
