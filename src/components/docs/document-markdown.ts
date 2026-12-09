/** Serialize the current documentation article, excluding shell and copy controls. */
export function documentMarkdown(
  article: HTMLElement,
  title: string,
  subtitle: string,
) {
  function read(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
    if (!(node instanceof HTMLElement)) return "";
    if (
      node.matches(
        'button, svg, [role="tablist"], .dq-line-number, .dq-copy-page, .dq-question-bar, [role="status"]',
      )
    )
      return "";
    if (node.tagName === "PRE") {
      const code = node.cloneNode(true) as HTMLElement;
      code.querySelectorAll(".dq-line-number").forEach((item) => item.remove());
      return `\n\n\`\`\`\n${code.textContent?.trim() ?? ""}\n\`\`\`\n\n`;
    }
    if (node.tagName === "TABLE") {
      const rows = [...node.querySelectorAll("tr")].map((row) =>
        [...row.children].map((cell) => read(cell).trim()),
      );
      if (!rows.length) return "";
      const lines = rows.map((row) => `| ${row.join(" | ")} |`);
      lines.splice(1, 0, `| ${rows[0].map(() => "---").join(" | ")} |`);
      return `\n\n${lines.join("\n")}\n\n`;
    }
    const content = [...node.childNodes].map(read).join("");
    if (/^H[1-6]$/.test(node.tagName))
      return `\n\n${"#".repeat(Number(node.tagName[1]))} ${content.trim()}\n\n`;
    if (node.tagName === "A")
      return `[${content}](${node.getAttribute("href") ?? ""})`;
    if (node.tagName === "LI") return `\n- ${content.trim()}`;
    if (node.tagName === "CODE") return `\`${content}\``;
    if (node.tagName === "STRONG") return `**${content}**`;
    if (node.tagName === "TR")
      return `\n| ${[...node.children]
        .map(read)
        .map((text) => text.trim())
        .join(" | ")} |`;
    if (["P", "SECTION", "UL", "OL", "TABLE"].includes(node.tagName))
      return `\n\n${content.trim()}\n\n`;
    return content;
  }
  return `# ${title}\n\n${subtitle}\n\n${[...article.childNodes].map(read).join("").trim()}`.replace(
    /\n{3,}/g,
    "\n\n",
  );
}
