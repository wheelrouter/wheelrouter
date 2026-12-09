// Three throwaway homepage directions on /?variant=A|B|C. No backend mutations.
import { Link } from '@tanstack/react-router'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, Check, Code2, Command, Layers3, ShieldCheck, Terminal, Waypoints } from 'lucide-react'
import { useEffect } from 'react'
import { WheelRouterMark } from '#/components/wheelrouter-logo'
import { useI18n } from '#/lib/i18n'
import { emptyModelSearch } from '#/lib/public-route-search'
import './home-design-prototype.css'

export type DesignVariant = 'A' | 'B' | 'C'
type Translate = (zh: string, en: string) => string
const variants: DesignVariant[] = ['A', 'B', 'C']

function Brand() {
  return <Link className="wd-brand" to="/" aria-label="WheelRouter"><WheelRouterMark size={34} /><span>WheelRouter<span className="wd-brand-dot" aria-hidden="true">·</span></span></Link>
}

function Navigation({ tx }: { tx: Translate }) {
  return <header className="wd-nav"><Brand /><nav aria-label={tx('方案导航', 'Concept navigation')}>
    <Link to="/models" search={emptyModelSearch}>{tx('模型目录', 'Models')}</Link>
    <Link to="/docs">{tx('开发文档', 'Developers')}</Link>
    <Link to="/pricing">{tx('价格与用量', 'Pricing')}</Link>
  </nav><Link className="wd-nav-login" to="/login">{tx('进入工作台', 'Workspace')}<ArrowUpRight size={16} /></Link></header>
}

function Actions({ tx }: { tx: Translate }) {
  return <div className="wd-actions"><Link className="wd-button" to="/login">{tx('受邀用户登录', 'Invited member sign in')}<ArrowUpRight size={17} /></Link><Link className="wd-text-link" to="/docs">{tx('阅读接入指南', 'Read the quickstart')}<ArrowRight size={16} /></Link></div>
}

export function VariantA({ tx }: { tx: Translate }) {
  return <div className="wd-paper"><Navigation tx={tx} />
    <section className="wd-paper-hero">
      <div className="wd-paper-intro"><p className="wd-kicker"><span />{tx('为认真构建产品的人', 'FOR PEOPLE WHO BUILD')}</p>
        <h1>{tx('模型可以换。', 'Models change.')}<br /><em>{tx('掌控感不变。', 'You stay in control.')}</em></h1>
        <p className="wd-lead">{tx('把模型选择、调用入口和费用记录放在一起。让精力回到产品，让每一次调用都有据可查。', 'One place for model choices, API access and usage records. More attention on your product. More clarity on every request.')}</p>
        <Actions tx={tx} /><p className="wd-note">{tx('受邀内测 · 限定用户与模型', 'PRIVATE BETA · SELECTED USERS AND MODELS')}</p>
      </div>
      <div className="wd-route-sheet" aria-label={tx('调用流程设计示意', 'Illustrative request flow')}>
        <div className="wd-sheet-head"><span>REQUEST / 001</span><span>{tx('流程示意', 'ILLUSTRATION')}</span></div>
        <div className="wd-request"><Code2 size={23} /><div><small>{tx('从你的应用开始', 'START WITH YOUR APP')}</small><strong>POST /v1/chat/completions</strong></div></div>
        <div className="wd-connector"><span /></div>
        <div className="wd-route-core"><WheelRouterMark size={37} /><div><strong>WheelRouter</strong><span>{tx('模型选择 · 路由策略 · 费用记录', 'Model · Routing policy · Usage record')}</span></div></div>
        <div className="wd-sheet-paths"><div><span>01</span><strong>{tx('按任务选模型', 'Choose for the task')}</strong><small>{tx('理解能力、价格和上下文', 'Capability, price and context')}</small></div><div><span>02</span><strong>{tx('按记录核用量', 'Check the record')}</strong><small>{tx('查看请求、token 和费用', 'Requests, tokens and cost')}</small></div></div>
        <div className="wd-sheet-foot"><ShieldCheck size={16} />{tx('控制权留在你的手里', 'Your choices. Your controls.')}</div>
      </div>
    </section>
    <section className="wd-principles"><div className="wd-principle-label">{tx('一个入口，三个重点。', 'ONE ENTRY. THREE PRIORITIES.')}<ArrowDown size={20} /></div>
      {[[tx('选择有依据', 'Choose with context'),tx('先看能力与价格，再决定用哪个模型。','Compare capabilities and prices before choosing.')],[tx('接入有连续性','Keep integrations familiar'),tx('通过 OpenAI 兼容接口连接现有应用。','Connect existing apps with an OpenAI-compatible API.')],[tx('费用有记录','Make costs readable'),tx('把每次调用与对应的用量记录放在一起。','Follow each request through its usage record.')]].map(([title,body],i)=><article key={title}><span>0{i+1}</span><h2>{title}</h2><p>{body}</p></article>)}
    </section>
    <div className="wd-bottom-line"><span>WHEELROUTER / PRIVATE BETA</span><span>{tx('少一些切换，多一些掌控。', 'Less switching. More control.')}</span></div>
  </div>
}

export function VariantB({ tx }: { tx: Translate }) {
  return <div className="wd-console"><Navigation tx={tx} />
    <div className="wd-console-layout"><aside className="wd-console-rail"><span className="wd-kicker">CONTROL ROOM</span><div className="wd-rail-active"><Command size={17} />{tx('控制概览','Overview')}</div><Link to="/models" search={emptyModelSearch}><Layers3 size={17} />{tx('模型目录','Models')}</Link><Link to="/docs"><Terminal size={17} />{tx('API 接入','API access')}</Link><Link to="/activity" search={{ generation: undefined, provider: undefined, q: undefined, status: undefined, workspace: undefined }}><Waypoints size={17} />{tx('调用记录','Activity')}</Link><small>{tx('界面概念 · 示例内容','UI CONCEPT · EXAMPLE CONTENT')}</small></aside>
      <div className="wd-console-main"><div className="wd-console-heading"><div><p className="wd-kicker">YOUR AI. UNDER CONTROL.</p><h1>{tx('每次调用，','Every request.')}<br />{tx('心中有数。','In clear view.')}</h1></div><p>{tx('模型、路由、用量。\n在一个工作空间里看清全程。','Models, routing, usage.\nSee the whole path in one workspace.')}</p></div>
        <div className="wd-console-strip"><span><i />{tx('受邀内测','PRIVATE BETA')}</span><span>OPENAI-COMPATIBLE</span><span>{tx('下方为流程示意，非实时状态','ILLUSTRATION · NOT LIVE TELEMETRY')}</span></div>
        <div className="wd-console-panels"><section className="wd-topology"><div className="wd-panel-title"><span>01 / {tx('请求路径','REQUEST PATH')}</span><Waypoints size={16}/></div><div className="wd-topology-content"><div className="wd-topology-node"><Code2 size={21}/><span>{tx('你的应用','Your app')}</span></div><div className="wd-flow-line"/><div className="wd-topology-node wd-topology-hub"><WheelRouterMark size={37}/><span>WheelRouter</span><small>{tx('路由与权限','Routing & access')}</small></div><div className="wd-flow-line"/><div className="wd-topology-node"><Layers3 size={21}/><span>{tx('已选模型','Selected model')}</span></div></div><p>{tx('请求完成后，用量与费用写入调用记录。','After completion, usage and cost appear in the request record.')}</p></section>
          <section className="wd-code-panel"><div className="wd-panel-title"><span>02 / {tx('接入示例','INTEGRATION')}</span><span>PYTHON</span></div><pre><code><span>from</span> openai <span>import</span> OpenAI{'\n\n'}client = OpenAI({'\n'}  api_key=<b>"YOUR_KEY"</b>,{'\n'}  base_url=<b>"YOUR_GATEWAY/v1"</b>{'\n'})</code></pre><Link to="/docs">{tx('查看完整接入文档','Read the integration guide')}<ArrowUpRight size={15}/></Link></section></div>
        <section className="wd-request-table"><div className="wd-panel-title"><span>03 / {tx('用量记录设计示意','USAGE RECORD CONCEPT')}</span><span>{tx('示例数据','SAMPLE DATA')}</span></div><div className="wd-table-row wd-table-head"><span>{tx('请求','REQUEST')}</span><span>{tx('调用方式','MODE')}</span><span>TOKENS</span><span>{tx('结果','RESULT')}</span></div>{[['req_example_01',tx('普通响应','JSON'),'240'],['req_example_02',tx('流式响应','SSE'),'360']].map(row=><div className="wd-table-row" key={row[0]}>{row.map(x=><span key={x}>{x}</span>)}<span className="wd-complete"><Check size={12}/>{tx('完成','Complete')}</span></div>)}</section>
        <Actions tx={tx}/>
      </div></div>
  </div>
}

export function VariantC({ tx }: { tx: Translate }) {
  return <div className="wd-studio"><Navigation tx={tx}/><section className="wd-studio-title"><p className="wd-kicker">THE SPACE BETWEEN IDEA & ANSWER</p><h1>{tx('好想法，','Good ideas.')}<br/><span>{tx('接上好模型。','Meet great models.')}</span></h1><div className="wd-studio-title-bottom"><p>{tx('给你的下一个产品，\n一个更清楚的 AI 起点。','A clearer AI starting point\nfor the next thing you build.')}</p><Actions tx={tx}/></div></section>
      <section className="wd-studio-collage"><div className="wd-studio-poster"><span>BUILD SOMETHING<br/>WORTH ASKING.</span><WheelRouterMark size={240}/><div><strong>WheelRouter</strong><small>{tx('独立构建，自由选择。','BUILD INDEPENDENTLY. CHOOSE FREELY.')}</small></div></div><div className="wd-studio-cards"><article><span className="wd-studio-index">01 / EXPLORE</span><div><h2>{tx('先找到适合的。','Find your fit.')}</h2><p>{tx('从写作到代码，从理解到推理。\n根据任务认识模型，而不只看名字。','Writing, coding, understanding, reasoning.\nMeet models through the work they do.')}</p><Link to="/models" search={emptyModelSearch}>{tx('探索模型目录','Explore the catalog')}<ArrowUpRight size={18}/></Link></div><div className="wd-topic-list"><span>{tx('写作','Writing')}</span><span>{tx('代码','Code')}</span><span>{tx('推理','Reasoning')}</span></div></article><article><span className="wd-studio-index">02 / MAKE IT YOURS</span><div><h2>{tx('接进你的作品。','Make it yours.')}</h2><p>{tx('用熟悉的 API 接入。\n在同一个地方查看调用和用量。','Integrate with a familiar API.\nKeep requests and usage in one place.')}</p><Link to="/docs">{tx('开始了解接入','See how to integrate')}<ArrowUpRight size={18}/></Link></div></article></div></section>
      <footer className="wd-studio-footer"><span>{tx('小范围开始，认真打磨。','START SMALL. BUILD WITH INTENTION.')}</span><span>{tx('受邀内测 · 限定用户与模型','PRIVATE BETA · SELECTED USERS & MODELS')}<ArrowUpRight size={20}/></span></footer>
    </div>
}

export default function HomeDesignPrototype({ variant, onChange }: { variant: DesignVariant; onChange: (next: DesignVariant) => void }) {
  const { locale } = useI18n()
  const tx: Translate = (zh, en) => locale === 'zh-CN' ? zh : en
  const names = { A: tx('A · 秩序与信任','A · Clarity & trust'), B: tx('B · 调用控制室','B · Control room'), C: tx('C · 构建者工作室','C · Builder studio') }
  const descriptions = { A: tx('暖白留白 / 左右分栏 / 费用与控制','Warm paper / split layout / cost & control'), B: tx('深色工作台 / 请求路径 / 高信息密度','Dark workspace / request path / dense information'), C: tx('鲜明品牌 / 编辑式排版 / 任务优先','Bold identity / editorial layout / task first') }
  const cycle = (offset: number) => onChange(variants[(variants.indexOf(variant) + offset + variants.length) % variants.length])
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !(event.target instanceof HTMLElement) || event.target.closest('input,textarea,select,[contenteditable="true"],[role="textbox"],[role="slider"]')) return
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); cycle(event.key === 'ArrowLeft' ? -1 : 1) }
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [variant, onChange])
  return <main className={`wheel-design wheel-design-${variant}`}>
    {variant === 'A' ? <VariantA tx={tx}/> : variant === 'B' ? <VariantB tx={tx}/> : <VariantC tx={tx}/>}
    <aside className="wd-switcher" aria-label={tx('首页设计方案切换','Homepage design switcher')}><span className="wd-prototype-tag">{tx('设计原型','DESIGN STUDY')}</span><button type="button" onClick={()=>cycle(-1)} aria-label={tx('上一个方案','Previous design')}><ArrowLeft size={19}/></button><div className="wd-current" aria-live="polite"><strong>{names[variant]}</strong><small>{descriptions[variant]}</small></div><button type="button" onClick={()=>cycle(1)} aria-label={tx('下一个方案','Next design')}><ArrowRight size={19}/></button><Link to="/" search={previous=>({...previous,variant:undefined})}>{tx('返回现有网站','Original site')}</Link></aside>
  </main>
}
