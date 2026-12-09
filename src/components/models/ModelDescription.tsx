import { Lexer, type Token } from "marked";
import type { ReactNode } from "react";

function safeLink(value: string): string | undefined {
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  if (value.startsWith("#")) return value;
  try {
    return ["https:", "http:"].includes(new URL(value).protocol)
      ? value
      : undefined;
  } catch {
    return undefined;
  }
}

function inline(tokens: Token[] | undefined): ReactNode {
  return tokens?.map((token, index) => {
    switch (token.type) {
      case "strong":
        return <strong key={index}>{inline(token.tokens)}</strong>;
      case "em":
        return <em key={index}>{inline(token.tokens)}</em>;
      case "codespan":
        return <code key={index}>{token.text}</code>;
      case "br":
        return <br key={index} />;
      case "link": {
        const href = safeLink(token.href);
        return href ? (
          <a key={index} href={href} rel="noreferrer">
            {inline(token.tokens)}
          </a>
        ) : (
          <span key={index}>{inline(token.tokens)}</span>
        );
      }
      case "text":
        return (
          <span key={index}>
            {token.tokens ? inline(token.tokens) : token.text}
          </span>
        );
      default:
        return <span key={index}>{token.raw}</span>;
    }
  });
}

/** Provider descriptions are untrusted Markdown; render elements, never raw HTML. */
export function ModelDescription({
  text,
  expanded,
}: {
  text: string;
  expanded: boolean;
}) {
  return (
    <div className={`model-description-text${expanded ? " is-expanded" : ""}`}>
      {text.split(/\n\s*\n/).map((paragraph, index) => (
        <p key={index}>{inline(Lexer.lexInline(paragraph))}</p>
      ))}
    </div>
  );
}
