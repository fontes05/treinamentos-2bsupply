"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { FileText, Plus, Pencil, Search, Trash2, Eye, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import BlogEditor from "@/components/blog/BlogEditor";
import BlogContent from "@/components/blog/BlogContent";
import { validateBlogContent, BLOG_CONTENT_LIMIT } from "@/lib/blog/content";
import { formatBlogDate, slugify, type BlogPost } from "@/lib/blog/types";

type AdminBlogPost = BlogPost & { palavras_chave?: string | null };

type Form = Pick<BlogPost, "titulo" | "slug" | "categoria" | "resumo" | "conteudo" | "autor" | "status"> & {
  imagem_url: string; seo_titulo: string; seo_descricao: string; palavras_chave: string;
};
const empty: Form = { titulo:"", slug:"", categoria:"", resumo:"", conteudo:"", autor:"Academia Brasileira de Suprimentos", status:"rascunho", imagem_url:"", seo_titulo:"", seo_descricao:"", palavras_chave:"" };
type Permissions = { view:boolean; create:boolean; edit:boolean; delete:boolean };
const none: Permissions = { view:false, create:false, edit:false, delete:false };
const API = "/api/admin/conteudos";
const inputStyle = "w-full rounded-md border border-zinc-300 bg-white p-3 text-sm !text-zinc-900";
async function call(url: string, init?: RequestInit) {
  const response = await fetch(url, { ...init, cache:"no-store" });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Falha na solicitação.");
  return result;
}

export default function ConteudosPage() {
  const [posts, setPosts] = useState<AdminBlogPost[]>([]);
  const [permissions, setPermissions] = useState<Permissions>(none);
  const [busca,setBusca] = useState("");
  const [status,setStatus] = useState("todos");
  const [categoria,setCategoria] = useState("todas");
  const [form,setForm] = useState<Form>(empty);
  const [editing,setEditing] = useState<string | null>(null);
  const [showForm,setShowForm] = useState(false);
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const [uploading,setUploading] = useState(false);
  const [uploadingContent,setUploadingContent] = useState(false);
  const [erro,setErro] = useState("");
  const [notice,setNotice] = useState("");

  async function load() {
    setLoading(true); setErro(""); setPermissions(none);
    try {
      const data = await call(API);
      setPosts(data.posts); setPermissions(data.permissions);
    } catch (error) {
      setPosts([]); setErro(error instanceof Error ? error.message : "Erro ao carregar.");
    } finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);
  const categorias = useMemo(() => [...new Set(posts.map(p => p.categoria))].sort(), [posts]);
  const filtered = posts.filter(p => (status === "todos" || p.status === status) &&
    (categoria === "todas" || p.categoria === categoria) &&
    (p.titulo+" "+p.slug+" "+p.categoria).toLowerCase().includes(busca.toLowerCase()));
  const set = (key: keyof Form, value: string) => setForm(old => ({...old,[key]:value}));
  function create() {
    setForm({...empty}); setEditing(null); setShowForm(true); setErro(""); setNotice("");
  }
  function edit(post: AdminBlogPost) {
    setForm({ titulo:post.titulo, slug:post.slug, categoria:post.categoria,
      resumo:post.resumo, conteudo:post.conteudo, autor:post.autor, status:post.status,
      imagem_url:post.imagem_url || "", seo_titulo:post.seo_titulo || "",
      seo_descricao:post.seo_descricao || "", palavras_chave:post.palavras_chave ?? "" });
    setEditing(post.id); setShowForm(true); setErro(""); setNotice("");
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (uploading || uploadingContent) return;
    try { validateBlogContent(form.conteudo); } catch (error) {
      setErro(error instanceof Error ? error.message : "Conteúdo inválido."); return;
    }
    setBusy(true); setErro(""); setNotice("");
    try {
      await call(API,{ method:editing ? "PATCH":"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({...form,id:editing}) });
      setShowForm(false); await load(); setNotice("Artigo salvo com sucesso.");
    } catch(error) { setErro(error instanceof Error ? error.message : "Erro ao salvar."); }
    finally { setBusy(false); }
  }
  async function remove(post: BlogPost) {
    if (!window.confirm("Excluir definitivamente o artigo: " + post.titulo + "?")) return;
    setBusy(true); setErro(""); setNotice("");
    try {
      await call(API,{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:post.id})});
      await load(); setNotice("Artigo excluído.");
    } catch(error) { setErro(error instanceof Error ? error.message : "Erro ao excluir."); }
    finally {setBusy(false);}
  }
  async function upload(file: File | undefined) {
    if (!file) return;
    setUploading(true); setErro("");
    try {
      const body = new FormData(); body.append("imagem",file);
      const result = await call(API+"/imagem",{method:"POST",headers:{"x-blog-upload":"1"},body});
      set("imagem_url",result.url);
    } catch(error) { setErro(error instanceof Error ? error.message : "Erro no envio."); }
    finally {setUploading(false);}
  }
  return (
    <div className="space-y-6 !text-zinc-900">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div><p className="text-sm font-medium !text-emerald-700">Conteúdos</p>
          <h1 className="text-3xl font-bold !text-zinc-900">Artigos do Blog</h1>
          <p className="mt-1 text-sm !text-zinc-500">Gerencie e publique conteúdos da Academia.</p></div>
        <div className="flex gap-2">
          <Button variant="outline" disabled={loading||busy} onClick={load}><RefreshCw size={16}/> Atualizar</Button>
          {permissions.create && <Button disabled={showForm||busy} onClick={create} className="!bg-emerald-600 !text-white"><Plus size={16}/> Novo artigo</Button>}
        </div>
      </div>
      {erro && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 !text-red-700">{erro}</p>}
      {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 !text-emerald-700">{notice}</p>}
      {showForm && (
        <Card className="!bg-white !text-zinc-900">
          <CardContent className="p-6">
            <h2 className="mb-5 text-xl font-semibold">{editing ? "Editar artigo" : "Novo artigo"}</h2>
            <form onSubmit={save} className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <label className="space-y-1 text-sm font-medium">Título
                  <Input required maxLength={180} value={form.titulo} onChange={e=>setForm(old=>({...old,titulo:e.target.value,slug:editing?old.slug:slugify(e.target.value)}))}/>
                </label>
                <label className="space-y-1 text-sm font-medium">Slug (URL)
                  <Input required maxLength={180} value={form.slug} onChange={e=>set("slug",e.target.value)}/>
                </label>
                <label className="space-y-1 text-sm font-medium">Categoria
                  <Input required maxLength={100} list="blog-categorias" value={form.categoria} onChange={e=>set("categoria",e.target.value)}/>
                  <datalist id="blog-categorias">{categorias.map(c=><option key={c} value={c}/>)}</datalist>
                </label>
                <label className="space-y-1 text-sm font-medium">Autor
                  <Input maxLength={180} value={form.autor} onChange={e=>set("autor",e.target.value)}/>
                </label>
              </div>
              <label className="block space-y-1 text-sm font-medium">Resumo
                <textarea required maxLength={500} rows={3} className={inputStyle} value={form.resumo} onChange={e=>set("resumo",e.target.value)}/>
              </label>
              <div className="block space-y-1">
                <p className="text-sm font-medium">Conteúdo</p>
                <BlogEditor key={editing ?? "new"} value={form.conteudo} onChange={value=>set("conteudo",value)}
                  onUploading={setUploadingContent} onError={setErro} disabled={busy||uploading}/>
              </div>
              <label className="block space-y-1 text-sm font-medium">URL da capa
                <Input value={form.imagem_url} onChange={e=>set("imagem_url",e.target.value)} placeholder="/blog/capa.webp ou URL pública do bucket"/>
              </label>
              <label className="block text-sm font-medium">Enviar capa (JPG, PNG ou WebP, até 4 MB)
                <input type="file" accept="image/jpeg,image/png,image/webp" className="mt-2 block" disabled={uploading||uploadingContent||busy} onChange={e=>void upload(e.target.files?.[0])}/>
                {uploading && <span className="block text-xs">Enviando imagem...</span>}
              </label>
              <div className="grid gap-4 md:grid-cols-2">
                <label className="space-y-1 text-sm font-medium">Título SEO (opcional)
                  <Input maxLength={180} value={form.seo_titulo} onChange={e=>set("seo_titulo",e.target.value)}/>
                </label>
                <label className="space-y-1 text-sm font-medium">Meta description (opcional)
                  <Input maxLength={320} value={form.seo_descricao} onChange={e=>set("seo_descricao",e.target.value)}/>
                </label>
              </div>
              <label className="block space-y-1 text-sm font-medium">Palavras-chave (opcional)
                <textarea maxLength={500} rows={3} className={inputStyle} value={form.palavras_chave} onChange={e=>set("palavras_chave",e.target.value)} placeholder="Ex.: inteligência artificial em compras, gestão de fornecedores, suprimentos"/>
                <span className="flex flex-wrap justify-between gap-2 text-xs font-normal !text-zinc-500">
                  <span>Separe as palavras-chave por vírgulas.</span>
                  <span>{form.palavras_chave.length}/500</span>
                </span>
              </label>
              <label className="block max-w-xs space-y-1 text-sm font-medium">Status
                <select className={inputStyle} value={form.status} onChange={e=>set("status",e.target.value)}>
                  <option value="rascunho">Rascunho</option><option value="publicado">Publicado</option>
                </select>
              </label>
              <details className="rounded-lg border border-zinc-200 p-4">
                <summary className="cursor-pointer font-medium">Prévia do texto (privada)</summary>
                <div className="mt-5 space-y-3">
                  <p className="text-xs !text-emerald-700">{form.categoria}</p>
                  <h2 className="text-2xl font-bold">{form.titulo || "Título do artigo"}</h2>
                  <p className="text-zinc-500">{form.resumo}</p>
                  <BlogContent content={form.conteudo}/>
                </div>
              </details>
              <div className="flex gap-3">
                <Button type="submit" disabled={busy||uploading||uploadingContent||form.conteudo.length>BLOG_CONTENT_LIMIT||(editing?!permissions.edit:!permissions.create)} className="!bg-emerald-600 !text-white">{busy?"Salvando...":"Salvar artigo"}</Button>
                <Button type="button" variant="outline" disabled={busy||uploading||uploadingContent} onClick={()=>setShowForm(false)}>Cancelar</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
      {permissions.view && <><div className="grid gap-4 sm:grid-cols-3">
        {[["Total de artigos",posts.length],["Publicados",posts.filter(p=>p.status==="publicado").length],["Rascunhos",posts.filter(p=>p.status==="rascunho").length]].map(([label,n])=>
          <Card key={label} className="!bg-white"><CardContent className="p-6"><p className="text-sm !text-zinc-500">{label}</p><p className="mt-2 text-3xl font-bold !text-zinc-900">{n}</p></CardContent></Card>)}
      </div>
      <Card className="!bg-white !text-zinc-900"><CardContent className="p-5">
        <div className="mb-5 flex flex-wrap gap-3">
          <div className="flex min-w-[200px] flex-1 items-center gap-2"><Search size={18}/><Input placeholder="Buscar artigos..." value={busca} onChange={e=>setBusca(e.target.value)}/></div>
          <select aria-label="Filtrar status" className="rounded-md border border-zinc-300 p-2" value={status} onChange={e=>setStatus(e.target.value)}><option value="todos">Todos os status</option><option value="publicado">Publicados</option><option value="rascunho">Rascunhos</option></select>
          <select aria-label="Filtrar categoria" className="rounded-md border border-zinc-300 p-2" value={categoria} onChange={e=>setCategoria(e.target.value)}><option value="todas">Todas as categorias</option>{categorias.map(c=><option key={c}>{c}</option>)}</select>
        </div>
        <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="border-b border-zinc-200 !text-zinc-500"><tr>{["Título","Categoria","Status","Publicação","Ações"].map(t=><th key={t} className="p-3">{t}</th>)}</tr></thead>
        <tbody>{filtered.map(p=><tr key={p.id} className="border-b border-zinc-100">
          <td className="p-3 font-medium"><FileText size={15} className="mr-2 inline"/>{p.titulo}</td><td className="p-3">{p.categoria}</td>
          <td className="p-3"><Badge className={p.status==="publicado"?"!bg-emerald-50 !text-emerald-700":"!bg-amber-50 !text-amber-700"}>{p.status==="publicado"?"Publicado":"Rascunho"}</Badge></td>
          <td className="p-3">{formatBlogDate(p.published_at)||"—"}</td>
          <td className="p-3"><div className="flex items-center gap-2">
            {p.status==="publicado" && <Link aria-label="Ver artigo" href={"/blog/"+p.slug} target="_blank" rel="noopener noreferrer"><Eye size={17}/></Link>}
            {permissions.edit && <button disabled={busy||showForm} aria-label="Editar artigo" onClick={()=>edit(p)}><Pencil size={17}/></button>}
            {permissions.delete && <button disabled={busy||showForm} aria-label="Excluir artigo" className="text-red-600" onClick={()=>void remove(p)}><Trash2 size={17}/></button>}
          </div></td>
        </tr>)}</tbody></table>
        {!filtered.length && !loading && <p className="py-8 text-center !text-zinc-500">Nenhum artigo encontrado.</p>}</div>
      </CardContent></Card></>}
      {loading && <p role="status" className="!text-zinc-500">Carregando artigos...</p>}
    </div>
  );
}
