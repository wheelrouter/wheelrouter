import { useEffect, useRef, useState, type FormEvent } from "react";
import { useI18n } from "#/lib/i18n";
import { contactCopy } from "./contact-copy";
import { Check } from "lucide-react";

const countryCodes =
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(
    " ",
  );
const spendRanges = [
  "Under $15K",
  "$15K - $50K",
  "$50K - $250K",
  "$250K - $1M",
  "$1M - $2.5M",
  "$2.5M+",
];

export function EnterpriseContactPage() {
  const { locale } = useI18n();
  const c = contactCopy[locale];
  const [step, setStep] = useState(1);
  const [draft, setDraft] = useState({
    email: "",
    intent: "",
    name: "",
    country: "",
    details: "",
    spend: "",
    region: false,
    dpa: false,
  });
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const stepTitle = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(step);
  useEffect(() => {
    if (previousStep.current !== step) stepTitle.current?.focus({ preventScroll: true });
    previousStep.current = step;
  }, [step]);
  const supportHref = `/support?locale=${locale}`;
  const firstValid =
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email) && Boolean(draft.intent);
  const names = new Intl.DisplayNames([locale], { type: "region" });
  const countries = countryCodes
    .map((code) => [code, names.of(code) ?? code])
    .sort((a, b) => a[1].localeCompare(b[1], locale));
  function update(key: keyof typeof draft, value: string | boolean) {
    setDraft((current) => ({ ...current, [key]: value }));
    setFeedback("");
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === 1) {
      if (!firstValid) return;
      if (draft.intent === "support") {
        window.location.href = supportHref;
        return;
      }
      setStep(2);
      return;
    }
    if (busy) return;
    const intent = Object.entries(c.intents).find(
      ([key]) => key === draft.intent,
    )?.[1];
    const text = [
      c.title,
      "",
      `${c.email}: ${draft.email}`,
      `${c.intent}: ${intent}`,
      `${c.name}: ${draft.name}`,
      `${c.country}: ${names.of(draft.country)}`,
      ...(draft.intent === "sales"
        ? [
            `${c.spend}: ${draft.spend}`,
            ...(draft.region ? [c.region] : []),
            ...(draft.dpa ? [c.dpa] : []),
          ]
        : []),
      "",
      `${c.details}\n${draft.details}`,
    ].join("\n");
    const submitter =
      event.nativeEvent instanceof SubmitEvent
        ? event.nativeEvent.submitter
        : null;
    setBusy(true);
    try {
      if (submitter?.getAttribute("value") === "download") {
        const url = URL.createObjectURL(
          new Blob([text], { type: "text/plain;charset=utf-8" }),
        );
        const link = document.createElement("a");
        link.href = url;
        link.download = "wheelrouter-enterprise-inquiry.txt";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setFeedback(c.downloaded);
      } else {
        await navigator.clipboard.writeText(text);
        setFeedback(c.copied);
      }
    } catch {
      setFeedback(c.failed);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="ent-page ent-contact-page">
      <div className="ent-contact-container">
        <aside className="ent-contact-help">
          <div>
            <p>{c.help}</p>
            <p>{c.helpBody}</p>
          </div>
          <a className="ent-primary" href={supportHref}>
            {c.support}
          </a>
        </aside>
        <section className="ent-contact-card" aria-labelledby="sales-title">
          <h1 id="sales-title">{c.title}</h1>
          <p className="ent-contact-intro">{c.intro}</p>
          <p className="ent-contact-intro">
            {c.assistance} <a href={supportHref}>{c.supportPage}</a>
            {locale === "zh-CN" ? "。" : "."}
          </p>
          <ol className="ent-contact-progress" aria-label={c.progress}>
            <li
              aria-current={step === 1 ? "step" : undefined}
              data-active={step === 1}
              data-completed={step === 2}
            >
              <span>
                {step === 2 ? <Check size={16} aria-hidden="true" /> : "1"}
              </span>
              {c.about}
            </li>
            <li
              aria-current={step === 2 ? "step" : undefined}
              data-active={step === 2}
            >
              <span>2</span>
              {c.needs}
            </li>
          </ol>
          <form onSubmit={submit}>
            <h2 className="sr-only" ref={stepTitle} tabIndex={-1}>
              {step === 1 ? c.about : c.needs}
            </h2>
            {step === 1 ? (
              <>
                <label className="ent-contact-field">
                  {c.email} <em>*</em>
                  <input
                    data-slot="sales-input"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    maxLength={254}
                    placeholder="jane@acme.com"
                    value={draft.email}
                    onChange={(e) => update("email", e.target.value)}
                  />
                </label>
                <label className="ent-contact-field">
                  {c.intent} <em>*</em>
                  <select
                    data-slot="sales-input"
                    name="intent"
                    required
                    value={draft.intent}
                    onChange={(e) => update("intent", e.target.value)}
                  >
                    <option value="" disabled>
                      {c.select}
                    </option>
                    {Object.entries(c.intents).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="ent-contact-actions">
                  <button
                    data-slot="enterprise-action"
                    className="ent-primary"
                    type="submit"
                    disabled={!firstValid}
                  >
                    {c.next}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="ent-contact-row">
                  <label className="ent-contact-field">
                    {c.name} <em>*</em>
                    <input
                      data-slot="sales-input"
                      name="name"
                      autoComplete="name"
                      required
                      maxLength={120}
                      placeholder={c.namePlaceholder}
                      value={draft.name}
                      onChange={(e) => update("name", e.target.value)}
                    />
                  </label>
                  <label className="ent-contact-field">
                    {c.country} <em>*</em>
                    <select
                      data-slot="sales-input"
                      name="country"
                      autoComplete="country"
                      required
                      value={draft.country}
                      onChange={(e) => update("country", e.target.value)}
                    >
                      <option value="" disabled>
                        {c.countryPlaceholder}
                      </option>
                      {countries.map(([code, name]) => (
                        <option key={code} value={code}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="ent-contact-field">
                  {c.details}
                  <textarea
                    data-slot="sales-input"
                    name="details"
                    rows={4}
                    maxLength={1000}
                    placeholder={c.detailsPlaceholder}
                    value={draft.details}
                    onChange={(e) => update("details", e.target.value)}
                  />
                  <small>
                    {draft.details.length.toLocaleString(locale)}/1,000{" "}
                    {c.characters}
                  </small>
                </label>
                {draft.intent === "sales" && (
                  <div className="ent-contact-row ent-contact-requirements">
                    <label className="ent-contact-field">
                      {c.spend} <em>*</em>
                      <select
                        data-slot="sales-input"
                        name="spend"
                        required
                        value={draft.spend}
                        onChange={(e) => update("spend", e.target.value)}
                      >
                        <option value="" disabled>
                          {c.range}
                        </option>
                        {spendRanges.map((range, index) => (
                          <option key={range} value={range}>
                            {index === 0 ? c.under : range}
                          </option>
                        ))}
                      </select>
                    </label>
                    <fieldset className="ent-contact-compliance">
                      <legend>{c.compliance}</legend>
                      <label>
                        <input
                          data-slot="sales-checkbox"
                          type="checkbox"
                          checked={draft.region}
                          onChange={(e) => update("region", e.target.checked)}
                        />
                        {c.region}
                      </label>
                      <label>
                        <input
                          data-slot="sales-checkbox"
                          type="checkbox"
                          checked={draft.dpa}
                          onChange={(e) => update("dpa", e.target.checked)}
                        />
                        {c.dpa}
                      </label>
                    </fieldset>
                  </div>
                )}
                <p className="ent-contact-notice">{c.local}</p>
                <div className="ent-contact-actions">
                  <button
                    data-slot="enterprise-action"
                    className="ent-secondary ent-contact-back"
                    type="button"
                    onClick={() => {
                      setStep(1);
                      setFeedback("");
                    }}
                    disabled={busy}
                  >
                    {c.back}
                  </button>
                  <button
                    data-slot="enterprise-action"
                    className="ent-secondary"
                    type="submit"
                    value="download"
                    disabled={busy}
                  >
                    {c.download}
                  </button>
                  <button
                    data-slot="enterprise-action"
                    className="ent-primary"
                    type="submit"
                    value="copy"
                    disabled={busy}
                  >
                    {c.copy}
                  </button>
                </div>
                <p className="ent-contact-feedback" role="status">
                  {feedback}
                </p>
              </>
            )}
          </form>
        </section>
      </div>
    </main>
  );
}
