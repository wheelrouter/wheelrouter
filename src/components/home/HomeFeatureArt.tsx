import { Check, LockKeyhole, Shield, Users } from 'lucide-react'
import brands from '#/components/chat/model-brand-icons.json'

const icons: Readonly<Record<string, string>> = brands.icons
const modelBrands = ['microsoft', 'nvidia', 'meta', 'google', 'amazon', 'deepseek', 'qwen', 'moonshotai', 'minimax', 'z-ai', 'mistral', 'anthropic', 'openai', 'google', 'xai', 'cohere', 'huggingface', 'perplexity', 'nousresearch', 'together', 'morph', 'inflection', 'liquid', 'inception', 'openai']
function Brand({ name }: { name: string }) {
  return <span className="home-art-brand">{icons[name] ? <img src={icons[name]} alt="" loading="lazy" referrerPolicy="no-referrer" onError={event => { event.currentTarget.style.visibility = 'hidden' }} /> : <span>{name.slice(0, 1).toUpperCase()}</span>}</span>
}
/** Decorative diagrams explain capabilities; they are not live traffic or performance data. */
export function HomeFeatureArt({ kind }: { kind: 'models' | 'routing' | 'usage' | 'keys' }) {
  return <div className={`home-reference-art home-reference-art-${kind}`} aria-hidden="true">
    {kind === 'models' && <div className="home-art-models">{modelBrands.map((brand, index) => <Brand key={`${brand}-${index}`} name={brand} />)}</div>}
    {kind === 'routing' && <div className="home-art-routing"><span className="home-art-route-label">WheelRouter</span><svg viewBox="0 0 260 100"><path d="M130 0 V20 C130 50 40 40 40 90 M130 0 V90 M130 0 V20 C130 50 220 40 220 90" /></svg><div><Brand name="openai" /><Brand name="anthropic" /><Brand name="google" /></div></div>}
    {kind === 'usage' && <div className="home-art-charts">{[0, 1].map(index => <div className="home-art-chart" key={index}><span>{index ? 'Tokens' : 'Usage'}</span><svg viewBox="0 0 210 95"><path d="M0 60 L10 63 L20 51 L30 60 L40 43 L50 51 L60 41 L70 49 L80 52 L90 43 L100 55 L110 48 L120 60 L130 63 L140 54 L150 60 L160 61 L170 46 L180 51 L190 50 L200 51 L210 47" /><path d="M0 44 L10 36 L20 37 L30 42 L40 24 L50 28 L60 46 L70 31 L80 36 L90 40 L100 32 L110 35 L120 28 L130 42 L140 36 L150 42 L160 43 L170 40 L180 44 L190 44 L200 34 L210 33" /><path d="M0 73 L20 70 L40 75 L60 69 L80 72 L100 67 L120 71 L140 66 L160 70 L180 69 L200 67 L210 70" /></svg></div>)}</div>}
    {kind === 'keys' && <div className="home-art-keys"><div><LockKeyhole size={15} /><span><Check size={19} /></span><LockKeyhole size={15} /></div><Shield size={111} strokeWidth={1} /><Users className="home-art-users" size={40} strokeWidth={1.2} /></div>}
  </div>
}
