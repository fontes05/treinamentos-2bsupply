"use client";

import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import { TextAlign } from "@tiptap/extension-text-align";
import { BLOG_CONTENT_LIMIT, readBlogDocument, safeBlogImage, safeBlogLink, serializeBlogDocument } from "@/lib/blog/content";

const BlogImage = Image.extend({
  parseHTML() {
    return [{
      tag: "img[src]",
      getAttrs: (element: HTMLElement | string) => {
        if (typeof element === "string") return false;
        return safeBlogImage(element.getAttribute("src")) ? {} : false;
      },
    }];
  },
});

type Props = {
  value: string;
  onChange: (value: string) => void;
  onUploading: (busy: boolean) => void;
  onError: (message: string) => void;
  disabled?: boolean;
};

const extensions = [
  StarterKit.configure({
    heading: { levels: [2, 3] },
    link: { openOnClick: false, autolink: false, linkOnPaste: true },
  }),
  BlogImage.configure({ allowBase64: false }),
  TableKit.configure({ table: { resizable: false } }),
  TextAlign.configure({ types: ["heading", "paragraph"] }),
];

async function sendImage(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 4 * 1024 * 1024) {
    throw new Error("Selecione imagens JPG, PNG ou WebP de até 4 MB.");
  }
  const body = new FormData();
  body.append("imagem", file);
  const response = await fetch("/api/admin/conteudos/imagem", { method: "POST", headers: { "x-blog-upload": "1" }, body });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !safeBlogImage(result.url)) throw new Error(result.error || "Não foi possível enviar a imagem.");
  return result.url as string;
}

export default function BlogEditor({ value, onChange, onUploading, onError, disabled = false }: Props) {
  // The parent mounts a fresh editor for each article; do not reset selection on keystrokes.
  const props = useRef({ onChange, onUploading, onError, disabled });
  props.current = { onChange, onUploading, onError, disabled };
  const [uploading, setUploading] = useState(false);
  const uploadLock = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<Editor | null>(null);
  const [initial] = useState(() => readBlogDocument(value));
  const editor = useEditor({
    extensions,
    content: initial,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        role: "textbox", "aria-label": "Conteúdo do artigo", "aria-multiline": "true",
        class: "min-h-[330px] outline-none p-4 md:p-5 text-sm leading-relaxed [&_p]:my-3 [&_h2]:my-4 [&_h2]:text-xl [&_h2]:font-bold [&_h3]:my-3 [&_h3]:text-lg [&_h3]:font-bold [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-6 [&_ol]:pl-6 [&_img]:my-4 [&_img]:max-w-full [&_img]:h-auto [&_img]:rounded-lg [&_a]:text-emerald-700 [&_a]:underline [&_table]:border-collapse [&_table]:w-full [&_td]:border [&_td]:border-zinc-300 [&_td]:p-2 [&_th]:border [&_th]:border-zinc-300 [&_th]:p-2 [&_th]:bg-zinc-100 [&_blockquote]:border-l-4 [&_blockquote]:pl-4 [&_pre]:bg-zinc-100 [&_pre]:p-3",
      },
      handlePaste: (_view, event) => {
        const files = Array.from(event.clipboardData?.files ?? []).filter(file => file.type.startsWith("image/"));
        if (!files.length) return false;
        event.preventDefault();
        if (editorRef.current) void uploadFiles(editorRef.current, files);
        return true;
      },
      handleDrop: (_view, event, _slice, moved) => {
        if (moved) return false;
        const files = Array.from(event.dataTransfer?.files ?? []).filter(file => file.type.startsWith("image/"));
        if (!files.length) return false;
        event.preventDefault();
        if (editorRef.current) void uploadFiles(editorRef.current, files);
        return true;
      },
    },
    onUpdate: ({ editor }) => props.current.onChange(serializeBlogDocument(editor.getJSON())),
  });

  useEffect(() => {
    editorRef.current = editor;
    if (editor && !editor.isDestroyed) editor.setEditable(!disabled && !uploadLock.current, false);
    return () => { editorRef.current = null; };
  }, [editor, disabled]);

  const selection = useEditorState({
    editor,
    selector: ({ editor }) => editor ? {
      bold: editor.isActive("bold"), italic: editor.isActive("italic"), underline: editor.isActive("underline"),
      strike: editor.isActive("strike"), heading2: editor.isActive("heading", { level: 2 }),
      heading3: editor.isActive("heading", { level: 3 }), bullet: editor.isActive("bulletList"),
      ordered: editor.isActive("orderedList"), link: editor.isActive("link"), image: editor.isActive("image"),
      table: editor.isActive("table"),
    } : null,
  });

  async function uploadFiles(target: Editor, files: File[]) {
    if (uploadLock.current || props.current.disabled || target.isDestroyed) return;
    uploadLock.current = true;
    const saved = target.state.selection.from;
    setUploading(true); props.current.onUploading(true); props.current.onError("");
    target.setEditable(false, false);
    try {
      let pos = saved;
      for (const file of files) {
        const src = await sendImage(file);
        if (target.isDestroyed) return;
        const alt = window.prompt("Texto alternativo da imagem (ALT):", "") ?? "";
        const title = window.prompt("Legenda da imagem (opcional):", "") ?? "";
        const inserted = target.chain().setTextSelection(Math.min(pos, target.state.doc.content.size)).setImage({ src, alt: alt.slice(0, 500), title: title.slice(0, 500) }).run();
        if (!inserted) throw new Error("Imagem enviada, mas não foi possível inseri-la.");
        pos = target.state.selection.to;
      }
    } catch (error) { props.current.onError(error instanceof Error ? error.message : "Falha no envio da imagem."); }
    finally {
      uploadLock.current = false;
      if (!target.isDestroyed) { target.setEditable(!props.current.disabled, false); target.commands.focus(); }
      setUploading(false); props.current.onUploading(false);
    }
  }

  function editLink() {
    if (!editor) return;
    const old = editor.getAttributes("link").href as string | undefined;
    const href = window.prompt("URL do link (https:// ou /cursos/...):", old ?? "");
    if (href === null) return;
    if (!href.trim()) { editor.chain().focus().extendMarkRange("link").unsetLink().run(); return; }
    if (!safeBlogLink(href.trim())) { onError("Link inválido."); return; }
    editor.chain().focus().extendMarkRange("link").setLink({ href: href.trim() }).run();
  }

  function editImage() {
    if (!editor?.isActive("image")) return;
    const attrs = editor.getAttributes("image");
    const alt = window.prompt("Texto alternativo (ALT):", attrs.alt || "");
    if (alt === null) return;
    const title = window.prompt("Legenda da imagem:", attrs.title || "");
    if (title === null) return;
    editor.chain().focus().updateAttributes("image", { alt: alt.slice(0,500), title: title.slice(0,500) }).run();
  }

  if (!editor) return <p role="status">Carregando editor...</p>;
  const locked = disabled || uploading;
  const button = (label: string, run: () => unknown, active = false, unavailable = false) =>
    <button type="button" disabled={locked || unavailable} aria-pressed={active} onMouseDown={event => event.preventDefault()} onClick={() => { if (!locked && !unavailable) run(); }}
      className={`rounded border px-2.5 py-1.5 text-xs font-medium disabled:opacity-40 ${active ? "border-emerald-500 bg-emerald-50 text-emerald-800" : "border-zinc-200 bg-white text-zinc-800 hover:bg-zinc-100"}`}>{label}</button>;

  return <div className="space-y-2">
    <div className="rounded-lg border border-zinc-300 bg-white !text-zinc-900">
      <div className="flex flex-wrap gap-1.5 border-b border-zinc-200 bg-zinc-50 p-2" role="toolbar" aria-label="Formatação do conteúdo">
        {button("Parágrafo", () => editor.chain().focus().setParagraph().run())}
        {button("H2", () => editor.chain().focus().toggleHeading({level:2}).run(), selection?.heading2)}
        {button("H3", () => editor.chain().focus().toggleHeading({level:3}).run(), selection?.heading3)}
        {button("Negrito", () => editor.chain().focus().toggleBold().run(), selection?.bold)}
        {button("Itálico", () => editor.chain().focus().toggleItalic().run(), selection?.italic)}
        {button("Sublinhado", () => editor.chain().focus().toggleUnderline().run(), selection?.underline)}
        {button("Tachado", () => editor.chain().focus().toggleStrike().run(), selection?.strike)}
        {button("Lista", () => editor.chain().focus().toggleBulletList().run(), selection?.bullet)}
        {button("Numerada", () => editor.chain().focus().toggleOrderedList().run(), selection?.ordered)}
        {button("Esquerda", () => editor.chain().focus().setTextAlign("left").run())}
        {button("Centro", () => editor.chain().focus().setTextAlign("center").run())}
        {button("Link", editLink, selection?.link)}
        {button("Imagem", () => fileRef.current?.click())}
        {button("ALT / legenda", editImage, false, !selection?.image)}
        {button("Tabela", () => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run())}
        {selection?.table && <>
          {button("+ Linha", () => editor.chain().focus().addRowAfter().run())}
          {button("+ Coluna", () => editor.chain().focus().addColumnAfter().run())}
          {button("− Linha", () => editor.chain().focus().deleteRow().run())}
          {button("− Coluna", () => editor.chain().focus().deleteColumn().run())}
          {button("Excluir tabela", () => editor.chain().focus().deleteTable().run())}
        </>}
        {button("Desfazer", () => editor.chain().focus().undo().run())}
        {button("Refazer", () => editor.chain().focus().redo().run())}
        <input ref={fileRef} type="file" hidden accept="image/jpeg,image/png,image/webp" multiple disabled={locked} onChange={event => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length) void uploadFiles(editor, files);
        }}/>
      </div>
      <div className="overflow-x-auto" aria-busy={locked}>
        <EditorContent editor={editor}/>
      </div>
    </div>
    <div className="flex flex-wrap justify-between gap-2 text-xs text-zinc-500">
      <span>{uploading ? "Enviando imagem..." : "Cole texto ou imagens, arraste arquivos ou use o botão Imagem."}</span>
      <span className={value.length > BLOG_CONTENT_LIMIT ? "font-bold text-red-600" : ""}>{value.length.toLocaleString("pt-BR")} / 50.000 (inclui formatação)</span>
    </div>
  </div>;
}
