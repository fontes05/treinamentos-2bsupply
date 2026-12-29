import type { CSSProperties, ReactNode } from "react";
import Image from "next/image";
import { readBlogDocument, safeBlogImage, safeBlogLink, type BlogNode } from "@/lib/blog/content";

function render(node: BlogNode, key: string): ReactNode {
  const children = node.content?.map((child, index) => render(child, key + "-" + index));
  const align = node.attrs?.textAlign;
  const style: CSSProperties | undefined = align === "left" || align === "center" || align === "right" || align === "justify" ? { textAlign: align } : undefined;
  switch (node.type) {
    case "doc": return <div key={key}>{children}</div>;
    case "text": {
      let value: ReactNode = node.text;
      for (const mark of node.marks ?? []) {
        switch (mark.type) {
          case "bold": value = <strong>{value}</strong>; break;
          case "italic": value = <em>{value}</em>; break;
          case "underline": value = <u>{value}</u>; break;
          case "strike": value = <s>{value}</s>; break;
          case "code": value = <code className="rounded border px-1 text-sm">{value}</code>; break;
          case "link": {
            const href = mark.attrs?.href;
            if (safeBlogLink(href)) value = <a href={href} className="font-medium underline underline-offset-2 text-[#22a66a] break-words">{value}</a>;
            break;
          }
        }
      }
      return <span key={key}>{value}</span>;
    }
    case "paragraph": return <p key={key} style={style} className="mb-5 whitespace-pre-wrap text-base leading-relaxed [overflow-wrap:anywhere] md:text-[17px]">{children}</p>;
    case "heading": return node.attrs?.level === 3
      ? <h3 key={key} style={style} className="mb-3 mt-6 text-lg font-bold md:text-xl">{children}</h3>
      : <h2 key={key} style={style} className="mb-4 mt-9 text-xl font-bold leading-tight md:text-2xl">{children}</h2>;
    case "hardBreak": return <br key={key}/>;
    case "horizontalRule": return <hr key={key} className="my-8 border-current opacity-20"/>;
    case "blockquote": return <blockquote key={key} className="my-6 border-l-4 border-emerald-500 pl-4 italic">{children}</blockquote>;
    case "bulletList": return <ul key={key} className="my-5 list-disc space-y-2 pl-7 [&_p]:mb-1">{children}</ul>;
    case "orderedList": return <ol key={key} start={Number(node.attrs?.start || 1)} className="my-5 list-decimal space-y-2 pl-7 [&_p]:mb-1">{children}</ol>;
    case "listItem": return <li key={key}>{children}</li>;
    case "codeBlock": return <pre key={key} className="my-5 overflow-x-auto rounded-lg border p-4 text-sm"><code>{children}</code></pre>;
    case "image": {
      const src = node.attrs?.src;
      if (!safeBlogImage(src)) return null;
      const alt = typeof node.attrs?.alt === "string" ? node.attrs.alt : "";
      const caption = typeof node.attrs?.title === "string" ? node.attrs.title : "";
      return <figure key={key} className="my-8">
        <Image src={src} alt={alt} width={1200} height={800} unoptimized className="h-auto max-w-full rounded-xl mx-auto" />
        {caption && <figcaption className="mt-2 text-center text-sm opacity-80">{caption}</figcaption>}
      </figure>;
    }
    case "table": return <div key={key} className="my-6 overflow-x-auto"><table className="w-full border-collapse text-sm"><tbody>{children}</tbody></table></div>;
    case "tableRow": return <tr key={key}>{children}</tr>;
    case "tableCell": return <td key={key} colSpan={Number(node.attrs?.colspan || 1)} rowSpan={Number(node.attrs?.rowspan || 1)} className="border border-current/20 p-3 align-top [&_p]:mb-1">{children}</td>;
    case "tableHeader": return <th key={key} colSpan={Number(node.attrs?.colspan || 1)} rowSpan={Number(node.attrs?.rowspan || 1)} className="border border-current/20 bg-emerald-500/10 p-3 text-left font-semibold align-top [&_p]:mb-1">{children}</th>;
    default: return null;
  }
}

export default function BlogContent({ content }: {content: string}) {
  try { return <div className="min-w-0 [overflow-wrap:anywhere]">{render(readBlogDocument(content), "article")}</div>; }
  catch { return <p>Não foi possível exibir o conteúdo deste artigo.</p>; }
}
