import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  ChartNoAxesCombined,
  Check,
  CheckCircle2,
  CircleX,
  Code2,
  CreditCard,
  FileText,
  GitBranch,
  Globe2,
  KeyRound,
  Layers3,
  LockKeyhole,
  Network,
  ShieldCheck,
  Users,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { useI18n } from "#/lib/i18n";
import { enterpriseCopy, type EnterpriseCopy } from "./enterprise-copy";

const featureIcons = [
  Globe2,
  GitBranch,
  ShieldCheck,
  CreditCard,
  KeyRound,
  LockKeyhole,
  ChartNoAxesCombined,
  Users,
  Wallet,
];
const problemIcons = [
  Network,
  GitBranch,
  KeyRound,
  Code2,
  ShieldCheck,
  ChartNoAxesCombined,
];
const infrastructureLinks = [
  "/dashboard#activity",
  "/dashboard#workspaces",
  "/dashboard#router-sim",
];
const providerNames = [
  "OpenAI",
  "Anthropic",
  "Google",
  "DeepSeek",
  "Mistral AI",
  "Meta",
];

export function EnterprisePage() {
  const { locale } = useI18n();
  const copy = enterpriseCopy[locale];
  const [dialog, setDialog] = useState<"provider" | null>(null);
  const dialogTrigger = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (dialog === null && dialogTrigger.current) {
      dialogTrigger.current.focus({ preventScroll: true });
      dialogTrigger.current = null;
    }
  }, [dialog]);
  function href(path: string) {
    const [pathname, hash] = path.split("#");
    return `${pathname}?locale=${locale}${hash ? `#${hash}` : ""}`;
  }
  const contactButton = (className = "ent-primary") => (
    <a
      href={href("/enterprise/form")}
      data-slot="enterprise-action"
      className={className}
    >
      {copy.contact}
    </a>
  );
  return (
    <main className="ent-page">
      <section className="ent-hero" aria-labelledby="ent-title">
        <div className="ent-hero-content">
          <p className="ent-eyebrow">
            <span />
            {copy.eyebrow}
            <span />
          </p>
          <h1 id="ent-title">
            {copy.title}
            <br />
            {copy.titleEnd}
          </h1>
          <p className="ent-subtitle">{copy.subtitle}</p>
          {contactButton()}
          <button
            type="button"
            data-slot="enterprise-action"
            className="ent-provider-link"
            onClick={(event) => {
              dialogTrigger.current = event.currentTarget;
              setDialog("provider");
            }}
          >
            {copy.provider} <ArrowUpRight size={15} />
          </button>
        </div>
        <div className="ent-provider-rail">
          <p>{copy.providerRail}</p>
          <div>
            {providerNames.map((name) => (
              <a
                key={name}
                href={href("/models")}
                className={`ent-provider-wordmark ent-provider-${name.toLowerCase().replace(/\s/g, "-")}`}
              >
                {name}
              </a>
            ))}
          </div>
        </div>
      </section>

      <section
        className="ent-section ent-complexity"
        aria-labelledby="ent-complexity-title"
      >
        <div className="ent-container">
          <header className="ent-section-heading">
            <h2 id="ent-complexity-title">
              {copy.complexity}
              <br />
              {copy.complexityEnd}
            </h2>
            <p>{copy.complexityBody}</p>
          </header>
          <div className="ent-problem-grid">
            {copy.problems.map(([problem, solution], index) => {
              const Icon = problemIcons[index];
              return (
                <article key={problem}>
                  <Icon size={26} strokeWidth={1.5} />
                  <div>
                    <p>
                      <CircleX size={16} />
                      {problem}
                    </p>
                    <h3>
                      <CheckCircle2 size={17} />
                      {solution}
                    </h3>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section className="ent-section" aria-labelledby="ent-infra-title">
        <div className="ent-container">
          <header className="ent-section-heading">
            <h2 id="ent-infra-title">{copy.infrastructure}</h2>
            <p>{copy.infrastructureBody}</p>
          </header>
          <div className="ent-infrastructure-grid">
            {copy.infrastructureCards.map(([title, body, action], index) => (
              <article key={title}>
                <InfrastructureIllustration variant={index} />
                <div className="ent-infrastructure-copy">
                  <h3>{title}</h3>
                  <p>{body}</p>
                  <a href={href(infrastructureLinks[index])}>
                    {action}
                    <ArrowRight size={16} />
                  </a>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section
        className="ent-section ent-production"
        aria-labelledby="ent-production-title"
      >
        <div className="ent-container">
          <header className="ent-section-heading">
            <h2 id="ent-production-title">{copy.production}</h2>
            <p>{copy.productionBody}</p>
          </header>
          <div className="ent-feature-grid">
            {copy.features.map(([title, body], index) => {
              const Icon = featureIcons[index];
              return (
                <article key={title}>
                  <Icon size={24} strokeWidth={1.5} />
                  <h3>{title}</h3>
                  <p>{body}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section
        className="ent-section ent-detail-section"
        aria-labelledby="ent-billing-title"
      >
        <div className="ent-container">
          <header className="ent-section-heading">
            <h2 id="ent-billing-title">{copy.billing}</h2>
          </header>
          <div className="ent-detail-grid">
            {copy.billingCards.map(([title, body, action], index) => (
              <article key={title}>
                {index === 0 ? <CreditCard size={26} /> : <Wallet size={26} />}
                <h3>{title}</h3>
                <p>{body}</p>
                <a href={href(index === 0 ? "/dashboard#credits" : "/pricing")}>
                  {action}
                  <ArrowRight size={16} />
                </a>
              </article>
            ))}
          </div>
        </div>
      </section>
      <section
        className="ent-section ent-detail-section"
        aria-labelledby="ent-agreements-title"
      >
        <div className="ent-container">
          <header className="ent-section-heading">
            <h2 id="ent-agreements-title">{copy.agreements}</h2>
          </header>
          <div className="ent-detail-grid">
            {copy.agreementCards.map(([title, body, action], index) => (
              <article key={title}>
                {index === 0 ? <Users size={26} /> : <FileText size={26} />}
                <h3>{title}</h3>
                <p>{body}</p>
                {index === 0 ? (
                  contactButton("ent-text-action")
                ) : (
                  <>
                    <a href={href("/docs")}>
                      {action}
                      <ArrowRight size={16} />
                    </a>
                    <a href={href("/roadmap")}>
                      {copy.roadmap}
                      <ArrowUpRight size={16} />
                    </a>
                    <div className="ent-api-links">
                      <a href="/openapi.json">OpenAPI JSON</a>
                      <a href="/openapi.yaml">OpenAPI YAML</a>
                    </div>
                  </>
                )}
              </article>
            ))}
          </div>
        </div>
      </section>
      <section className="ent-final">
        <h2>{copy.finalTitle}</h2>
        <p>{copy.finalBody}</p>
        <div>
          {contactButton()}
          <a className="ent-secondary" href={href("/register")}>
            {copy.signup}
            <ArrowRight size={17} />
          </a>
        </div>
      </section>
      {dialog && (
        <EnterpriseInquiryDialog
          copy={copy}
          provider={dialog === "provider"}
          onInquiry={() => { window.location.href = href("/enterprise/form"); }}
          onClose={() => setDialog(null)}
        />
      )}
    </main>
  );
}

function InfrastructureIllustration({ variant }: { variant: number }) {
  return (
    <div
      className={`ent-illustration ent-illustration-${variant}`}
      aria-hidden="true"
    >
      {variant === 0 && (
        <div className="ent-trace">
          <div className="ent-trace-root">
            <Activity size={18} />
            <span />
            <Check size={15} />
          </div>
          <div className="ent-trace-children">
            {[0, 1, 2].map((item) => (
              <div key={item}>
                <Layers3 size={16} />
                <span />
                <Check size={14} />
              </div>
            ))}
          </div>
        </div>
      )}
      {variant === 1 && (
        <div className="ent-spend">
          <Wallet size={24} />
          <div className="ent-spend-lines">
            <span />
            <span />
          </div>
          <div className="ent-spend-track">
            <span />
          </div>
          <div className="ent-spend-bars">
            {[28, 41, 35, 56, 48, 64, 70, 61, 79, 88].map((height, index) => (
              <i key={index} style={{ height: `${height}%` }} />
            ))}
          </div>
        </div>
      )}
      {variant === 2 && (
        <div className="ent-privacy">
          <div>
            <Code2 size={25} />
          </div>
          <i />
          <div className="ent-shield">
            <ShieldCheck size={44} strokeWidth={1.5} />
          </div>
          <i />
          <div>
            <Zap size={25} />
          </div>
        </div>
      )}
    </div>
  );
}

export function EnterpriseInquiryDialog({
  copy,
  provider,
  onInquiry,
  onClose,
}: {
  copy: EnterpriseCopy;
  provider: boolean;
  onInquiry: () => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  function closeDialog() {
    dialogRef.current?.close();
    onClose();
  }
  async function exportInquiry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const text = [
      copy.inquiryTitle,
      "",
      `${copy.name}: ${values.get("name")}`,
      `${copy.email}: ${values.get("email")}`,
      `${copy.company}: ${values.get("company")}`,
      `${copy.volume}: ${values.get("volume") || "—"}`,
      "",
      `${copy.useCase}\n${values.get("useCase")}`,
    ].join("\n");
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute(
      "value",
    );
    setBusy(true);
    try {
      if (action === "download") {
        const url = URL.createObjectURL(
          new Blob([text], { type: "text/plain;charset=utf-8" }),
        );
        const link = document.createElement("a");
        link.href = url;
        link.download = "ai-gateway-enterprise-inquiry.txt";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setFeedback(copy.downloaded);
      } else {
        await navigator.clipboard.writeText(text);
        setFeedback(copy.copied);
      }
    } catch {
      setFeedback(copy.failed);
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      className="ent-dialog"
      ref={dialogRef}
      aria-labelledby="ent-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        closeDialog();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          const rect = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
          )
            closeDialog();
        }
      }}
    >
      <button
        type="button"
        data-slot="enterprise-action"
        className="ent-dialog-close"
        aria-label={copy.close}
        onClick={closeDialog}
      >
        <X size={20} />
      </button>
      <h2 id="ent-dialog-title">
        {provider ? copy.providerTitle : copy.inquiryTitle}
      </h2>
      <p>{provider ? copy.providerBody : copy.inquiryBody}</p>
      {provider ? (
        <div className="ent-dialog-actions">
          <a className="ent-secondary" href="/openapi.json">
            {copy.api}
            <ArrowUpRight size={16} />
          </a>
          <button
            type="button"
            data-slot="enterprise-action"
            className="ent-primary"
            onClick={onInquiry}
          >
            {copy.inquiry}
          </button>
        </div>
      ) : (
        <form onSubmit={exportInquiry} onChange={() => setFeedback("")}>
          <div className="ent-form-row">
            <label>
              {copy.name}
              <input name="name" autoComplete="name" required maxLength={120} />
            </label>
            <label>
              {copy.email}
              <input
                name="email"
                type="email"
                autoComplete="email"
                required
                maxLength={254}
              />
            </label>
          </div>
          <label>
            {copy.company}
            <input
              name="company"
              autoComplete="organization"
              required
              maxLength={160}
            />
          </label>
          <label>
            {copy.volume}
            <input
              name="volume"
              placeholder={copy.volumePlaceholder}
              maxLength={160}
            />
          </label>
          <label>
            {copy.useCase}
            <textarea name="useCase" rows={4} required maxLength={4000} />
          </label>
          <div className="ent-dialog-actions">
            <button
              type="submit"
              data-slot="enterprise-action"
              className="ent-primary"
              value="copy"
              disabled={busy}
            >
              {copy.copy}
            </button>
            <button
              type="submit"
              data-slot="enterprise-action"
              className="ent-secondary"
              value="download"
              disabled={busy}
            >
              {copy.download}
            </button>
          </div>
          <p className="ent-form-feedback" role="status">
            {feedback}
          </p>
        </form>
      )}
    </dialog>
  );
}
