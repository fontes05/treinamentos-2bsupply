/** Versioned rich documents are stored in the existing TEXT column. */
export const BLOG_DOC_PREFIX = "BLOGDOC1:";
export const BLOG_CONTENT_LIMIT = 50000;

export type BlogMark = { type: string; attrs?: Record<string, unknown> };
export type BlogNode = {
  type: string;
  attrs?: Record<string, unknown>;
  marks?: BlogMark[];
  text?: string;
  content?: BlogNode[];
};

const nodeTypes = new Set([
  "doc", "paragraph", "heading", "text", "hardBreak", "horizontalRule",
  "blockquote", "bulletList", "orderedList", "listItem", "codeBlock",
  "image", "table", "tableRow", "tableHeader", "tableCell",
]);
const blockTypes = new Set(["paragraph","heading","blockquote","bulletList","orderedList","codeBlock","horizontalRule","image","table"]);
const inlineTypes = new Set(["text","hardBreak"]);
function allowsChild(parent: string, child: string) {
  switch (parent) {
    case "doc": case "blockquote": case "listItem": case "tableCell": case "tableHeader": return blockTypes.has(child);
    case "paragraph": case "heading": return inlineTypes.has(child);
    case "codeBlock": return child === "text";
    case "bulletList": case "orderedList": return child === "listItem";
    case "table": return child === "tableRow";
    case "tableRow": return child === "tableCell" || child === "tableHeader";
    default: return false;
  }
}
const markTypes = new Set(["bold", "italic", "underline", "strike", "code", "link"]);
const alignments = new Set(["left", "center", "right", "justify"]);

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Conteúdo inválido.");
  return value as Record<string, unknown>;
}

export function safeBlogImage(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2000 || /[\\\s\x00-\x1f]/.test(value)) return false;
  if (/^\/blog\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\.(?:webp|png|jpe?g|avif)$/i.test(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      url.hostname === "taydbrfqmgvjzelvablx.supabase.co" && !url.port &&
      !url.username && !url.password && !url.search && !url.hash &&
      /^\/storage\/v1\/object\/public\/treinamentos-media\/blog\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\.(?:webp|png|jpe?g|avif)$/i.test(url.pathname);
  } catch { return false; }
}

export function safeBlogLink(value: unknown): value is string {
  if (typeof value !== "string" || !value || value.length > 2000 || /[\\\s\x00-\x1f]/.test(value)) return false;
  if (/^\/(?!\/)/.test(value) || /^#[a-zA-Z0-9_-]+$/.test(value)) return true;
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password;
  } catch { return false; }
}

function shortString(value: unknown, max: number) {
  return typeof value === "string" ? value.slice(0, max) : "";
}

function positiveInt(value: unknown, max = 100) {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= max ? value : 1;
}

/** Rebuild from allowlisted node types/attributes; never accept arbitrary HTML. */
export function normalizeBlogDocument(input: unknown): BlogNode {
  let count = 0;
  function visit(value: unknown, depth: number): BlogNode {
    if (++count > 5000 || depth > 32) throw new Error("Conteúdo muito complexo.");
    const n = record(value);
    if (typeof n.type !== "string" || !nodeTypes.has(n.type) || (n.type === "doc" && depth !== 0)) throw new Error("Formato de conteúdo não suportado.");
    const type = n.type;
    const attrs = n.attrs == null ? {} : record(n.attrs);
    const out: BlogNode = { type };
    if (type === "text") {
      if (typeof n.text !== "string" || !n.text) throw new Error("Texto inválido.");
      out.text = n.text;
    }
    if (type === "heading" || type === "paragraph") {
      out.attrs = {};
      if (type === "heading") out.attrs.level = attrs.level === 3 ? 3 : 2;
      if (typeof attrs.textAlign === "string" && alignments.has(attrs.textAlign)) out.attrs.textAlign = attrs.textAlign;
    }
    if (type === "orderedList") out.attrs = { start: positiveInt(attrs.start, 10000) };
    if (type === "image") {
      if (!safeBlogImage(attrs.src)) throw new Error("Envie imagens pelo botão do editor ou use a biblioteca de imagens do blog.");
      out.attrs = { src: attrs.src, alt: shortString(attrs.alt, 500), title: shortString(attrs.title, 500) };
    }
    if (type === "tableCell" || type === "tableHeader") {
      out.attrs = { colspan: positiveInt(attrs.colspan), rowspan: positiveInt(attrs.rowspan) };
    }
    if (n.marks != null) {
      if (type !== "text" || !Array.isArray(n.marks) || n.marks.length > 10) throw new Error("Formatação inválida.");
      out.marks = n.marks.map(value => {
        const mark = record(value);
        if (typeof mark.type !== "string" || !markTypes.has(mark.type)) throw new Error("Formatação não suportada.");
        if (mark.type === "link") {
          const a = record(mark.attrs);
          if (!safeBlogLink(a.href)) throw new Error("Link inválido. Use um endereço HTTPS ou uma URL interna.");
          return { type: "link", attrs: { href: a.href } };
        }
        return { type: mark.type };
      });
    }
    if (n.content != null) {
      if (!Array.isArray(n.content) || ["text","image","hardBreak","horizontalRule"].includes(type)) throw new Error("Estrutura de conteúdo inválida.");
      out.content = n.content.map(child => visit(child, depth + 1));
      if (out.content.some(child => !allowsChild(type, child.type))) throw new Error("Estrutura de conteúdo inválida.");
    }
    if (["doc","blockquote","bulletList","orderedList","listItem","table","tableRow","tableCell","tableHeader"].includes(type) && !out.content?.length) {
      throw new Error("Estrutura de conteúdo incompleta.");
    }
    return out;
  }
  const doc = visit(input, 0);
  if (doc.type !== "doc" || !doc.content?.length) throw new Error("Informe o conteúdo do artigo.");
  return doc;
}

export function isRichBlogContent(value: string) {
  return value.startsWith(BLOG_DOC_PREFIX);
}

export function legacyBlogDocument(value: string): BlogNode {
  const content: BlogNode[] = value.split(/\r?\n/).filter(line => line.trim()).map(line =>
    line.trim().startsWith("## ")
      ? { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: line.trim().slice(3) || " " }] }
      : { type: "paragraph", content: [{ type: "text", text: line }] },
  );
  return { type: "doc", content: content.length ? content : [{ type: "paragraph" }] };
}

export function readBlogDocument(value: string): BlogNode {
  if (!isRichBlogContent(value)) return legacyBlogDocument(value);
  return normalizeBlogDocument(JSON.parse(value.slice(BLOG_DOC_PREFIX.length)));
}

export function serializeBlogDocument(doc: unknown) {
  return BLOG_DOC_PREFIX + JSON.stringify(doc);
}

function visibleText(node: BlogNode): string {
  return node.text ?? (node.content ?? []).map(visibleText).join(node.type === "paragraph" || node.type === "heading" ? "" : " ");
}

function hasImage(node: BlogNode): boolean {
  return node.type === "image" || (node.content ?? []).some(hasImage);
}

export function validateBlogContent(value: string) {
  if (!value.trim() || value.length > BLOG_CONTENT_LIMIT) throw new Error("O conteúdo deve ocupar até 50.000 caracteres, incluindo formatação.");
  if (!isRichBlogContent(value)) return value;
  const doc = readBlogDocument(value);
  if (!visibleText(doc).trim() && !hasImage(doc)) throw new Error("Informe o conteúdo do artigo.");
  const normalized = serializeBlogDocument(doc);
  if (normalized.length > BLOG_CONTENT_LIMIT) throw new Error("O conteúdo ultrapassa o limite de 50.000 caracteres.");
  return normalized;
}

export function blogContentText(value: string) {
  if (!isRichBlogContent(value)) return value;
  try { return visibleText(readBlogDocument(value)); } catch { return ""; }
}
