/**
 * Safe Markdown renderer that builds DOM nodes directly (zero innerHTML).
 * Treats all external DESIGN.md text as untrusted data, not HTML or instructions.
 * Blocks dangerous URL schemes (javascript:, data:, vbscript:) and resolves
 * relative repository links safely to GitHub.
 */

const BLOCKED_SCHEME = /^(?:javascript|vbscript|data|file):/i;

export function resolveSafeUrl(href, context = {}) {
  if (!href || typeof href !== "string") return null;
  const trimmed = href.trim();
  if (!trimmed || BLOCKED_SCHEME.test(trimmed)) return null;

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.toString();
      }
      return null;
    } catch {
      return null;
    }
  }

  // Relative link inside a DESIGN.md file -> resolve against its directory on GitHub.
  if (context.repo && context.commit && context.guidePath) {
    try {
      const baseDir = context.guidePath.split("/").slice(0, -1).join("/");
      const base = new URL(
        `https://github.com/${context.repo}/blob/${context.commit}/${baseDir ? baseDir + "/" : ""}`
      );
      const resolved = new URL(trimmed, base);
      if (resolved.hostname === "github.com" && resolved.pathname.startsWith(`/${context.repo}/`)) {
        return resolved.toString();
      }
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Parses inline markdown tokens into safe plain AST nodes (text, strong, code, link).
 * Images inside markdown are rendered as external links instead of auto-loading
 * unvetted third-party media inside the guide reader.
 */
export function parseInlineTokens(line, context = {}) {
  const tokens = [];
  const pattern =
    /(!?\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\))|(`([^`]+)`)|(\*\*([^*]+)\*\*)|(__([^_]+)__)/g;
  let lastIndex = 0;
  let match;

  while ((match = pattern.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: "text", value: line.slice(lastIndex, match.index) });
    }

    if (match[1]) {
      const isImage = match[1].startsWith("!");
      const label = (match[2] || (isImage ? "View image on GitHub" : match[3])).trim();
      const safeUrl = resolveSafeUrl(match[3], context);
      if (safeUrl) {
        tokens.push({
          type: "link",
          label: isImage ? `Image: ${label}` : label,
          href: safeUrl,
        });
      } else {
        tokens.push({ type: "text", value: label });
      }
    } else if (match[4]) {
      tokens.push({ type: "code", value: match[5] });
    } else if (match[6]) {
      tokens.push({ type: "strong", value: match[7] });
    } else if (match[8]) {
      tokens.push({ type: "strong", value: match[9] });
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < line.length) {
    tokens.push({ type: "text", value: line.slice(lastIndex) });
  }

  return tokens;
}

/**
 * Strips simple inline HTML tags like <img ...> into readable text markers so
 * raw markup from source DESIGN.md files never executes or breaks reading flow.
 */
export function sanitizeMarkdownLine(line) {
  return String(line || "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<img\b[^>]*>/gi, "[Image linked on GitHub]")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/?[a-zA-Z][^>]*>/g, "")
    .replace(/&#x27;/gi, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

function appendInline(parent, text, context) {
  const cleaned = sanitizeMarkdownLine(text);
  const tokens = parseInlineTokens(cleaned, context);
  for (const tok of tokens) {
    if (tok.type === "text") {
      parent.appendChild(document.createTextNode(tok.value));
    } else if (tok.type === "strong") {
      const strong = document.createElement("strong");
      strong.textContent = tok.value;
      parent.appendChild(strong);
    } else if (tok.type === "code") {
      const code = document.createElement("code");
      code.textContent = tok.value;
      parent.appendChild(code);
    } else if (tok.type === "link") {
      const a = document.createElement("a");
      a.textContent = tok.label;
      a.href = tok.href;
      a.target = "_blank";
      a.rel = "noopener noreferrer nofollow";
      parent.appendChild(a);
    }
  }
}

function splitTableRow(row) {
  return row
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

export function renderSafeMarkdown(container, markdown, context = {}) {
  container.textContent = "";
  const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code blocks
    if (trimmed.startsWith("```")) {
      const codeLines = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      const pre = document.createElement("pre");
      const code = document.createElement("code");
      code.textContent = codeLines.join("\n");
      pre.appendChild(code);
      container.appendChild(pre);
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = Math.min(4, Math.max(2, headingMatch[1].length + 1));
      const h = document.createElement(`h${level}`);
      appendInline(h, headingMatch[2], context);
      container.appendChild(h);
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      container.appendChild(document.createElement("hr"));
      i += 1;
      continue;
    }

    // Markdown table
    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])
    ) {
      const headers = splitTableRow(trimmed);
      i += 2;
      const wrap = document.createElement("div");
      wrap.className = "md-table-wrap";
      const table = document.createElement("table");
      const thead = document.createElement("thead");
      const headTr = document.createElement("tr");
      for (const h of headers) {
        const th = document.createElement("th");
        appendInline(th, h, context);
        headTr.appendChild(th);
      }
      thead.appendChild(headTr);
      table.appendChild(thead);

      const tbody = document.createElement("tbody");
      while (i < lines.length && lines[i].trim().includes("|")) {
        const cells = splitTableRow(lines[i]);
        const tr = document.createElement("tr");
        for (let c = 0; c < headers.length; c += 1) {
          const td = document.createElement("td");
          appendInline(td, cells[c] || "", context);
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
        i += 1;
      }
      table.appendChild(tbody);
      wrap.appendChild(table);
      container.appendChild(wrap);
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const ul = document.createElement("ul");
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        const li = document.createElement("li");
        appendInline(li, lines[i].trim().replace(/^[-*+]\s+/, ""), context);
        ul.appendChild(li);
        i += 1;
      }
      container.appendChild(ul);
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const ol = document.createElement("ol");
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        const li = document.createElement("li");
        appendInline(li, lines[i].trim().replace(/^\d+\.\s+/, ""), context);
        ol.appendChild(li);
        i += 1;
      }
      container.appendChild(ol);
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      const bq = document.createElement("blockquote");
      appendInline(bq, quoteLines.join(" "), context);
      container.appendChild(bq);
      continue;
    }

    // Paragraph (combine contiguous non-special lines)
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,4}\s+|[-*+]\s+|\d+\.\s+|```|>)/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    const text = paraLines.join(" ").trim();
    if (sanitizeMarkdownLine(text).trim()) {
      const p = document.createElement("p");
      appendInline(p, text, context);
      container.appendChild(p);
    }
  }
}
