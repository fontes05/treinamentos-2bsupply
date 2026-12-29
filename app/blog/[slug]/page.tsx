import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getPublishedPost, getPublishedPosts } from "@/lib/blog/public";
import { formatBlogDate, readingTime } from "@/lib/blog/types";

const SITE = "https://absuprimentos.com.br";
type Props = { params: Promise<{slug:string}> };
export const dynamic = "force-dynamic";

export async function generateMetadata({params}:Props):Promise<Metadata> {
  const {slug} = await params;
  const post = await getPublishedPost(slug);
  if (!post) return {robots:{index:false,follow:false}};
  const title = post.seo_titulo || post.titulo+" | 2BSUPPLY";
  const description = post.seo_descricao || post.resumo;
  const url = SITE+"/blog/"+post.slug;
  const images = post.imagem_url ? [{url:post.imagem_url,alt:post.titulo}] : undefined;
  return {metadataBase:new URL(SITE),title:{absolute:title},description,alternates:{canonical:url},
    openGraph:{type:"article",locale:"pt_BR",siteName:"Academia Brasileira de Suprimentos",title,description,url,images,publishedTime:post.published_at||undefined,modifiedTime:post.updated_at,section:post.categoria},
    twitter:{card:images?"summary_large_image":"summary",title,description,images:images?.map(i=>i.url)}};
}

export default async function BlogArticlePage({params}:Props) {
  const {slug} = await params;
  const p = await getPublishedPost(slug);
  if (!p) notFound();
  const related = (await getPublishedPosts()).filter(i=>i.id!==p.id).sort((a,b)=>Number(b.categoria===p.categoria)-Number(a.categoria===p.categoria)).slice(0,3);
  const url = SITE+"/blog/"+p.slug;
  const jsonLd = {"@context":"https://schema.org","@graph":[
    {"@type":"BlogPosting","@id":url+"#article",headline:p.titulo,description:p.resumo,mainEntityOfPage:{"@type":"WebPage","@id":url},
      datePublished:p.published_at,dateModified:p.updated_at,articleSection:p.categoria,inLanguage:"pt-BR",author:{"@type":p.autor==="Academia Brasileira de Suprimentos"?"Organization":"Person",name:p.autor},publisher:{"@id":SITE+"/#organization"},...(p.imagem_url?{image:new URL(p.imagem_url,SITE).href}:{})},
    {"@type":"BreadcrumbList",itemListElement:[{"@type":"ListItem",position:1,name:"Início",item:SITE},{"@type":"ListItem",position:2,name:"Blog",item:SITE+"/blog"},{"@type":"ListItem",position:3,name:p.titulo,item:url}]}
  ]};
  return <main>
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(jsonLd).replace(/</g,"\\u003c")}}/>
    <section className="border-b py-12 md:py-16" style={{borderColor:"var(--border)",background:"radial-gradient(ellipse at top right, rgba(34,199,122,.10), transparent 55%)"}}>
      <div className="container"><nav aria-label="Breadcrumb" className="mb-8 flex flex-wrap items-center gap-3 text-sm text-[var(--text-soft)]"><Link href="/">Início</Link><span>/</span><Link href="/blog">Blog</Link><span>/</span><span aria-current="page">{p.categoria}</span></nav>
        <span className="section-kicker">{p.categoria}</span><h1 className="mt-4 max-w-5xl text-3xl font-bold leading-tight md:text-5xl">{p.titulo}</h1>
        <p className="mt-5 max-w-3xl text-lg leading-relaxed text-[var(--text-soft)]">{p.resumo}</p>
        <div className="mt-6 flex flex-wrap items-center gap-4 text-sm text-[var(--text-muted)]"><span>{p.autor}</span><span>{formatBlogDate(p.published_at)}</span><span>{readingTime(p.conteudo)} min de leitura</span></div>
      </div>
    </section>
    <section className="py-12 md:py-16"><div className="container"><div className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1fr)_300px]">
      <article className="min-w-0">
        {p.imagem_url && <Image src={p.imagem_url} alt={p.titulo} width={1200} height={630} unoptimized className="mb-10 h-auto w-full rounded-2xl object-cover"/>}
        {p.conteudo.split(/\r?\n/).map((line,i)=>line.trim().startsWith("## ")?
          <h2 key={i} className="mb-4 mt-9 text-xl font-bold leading-tight md:text-2xl">{line.trim().slice(3)}</h2>:
          line.trim()?<p key={i} className="mb-5 text-base leading-relaxed text-[var(--text-soft)] md:text-[17px]">{line}</p>:null)}
        <div className="mt-12 rounded-2xl border p-7 md:p-9" style={{borderColor:"var(--border)",background:"var(--surface-solid)"}}>
          <span className="section-kicker">Desenvolvimento profissional</span><h2 className="mt-3 text-2xl font-bold">Quer aprofundar seus conhecimentos?</h2>
          <p className="my-4 text-[var(--text-soft)]">Conheça os treinamentos da Academia Brasileira de Suprimentos e desenvolva novas competências para sua carreira.</p><Link href="/cursos" className="primary-button inline-flex">Conheça nossos treinamentos →</Link>
        </div><Link href="/blog" className="mt-8 inline-block font-medium text-[#22c77a]">← Voltar para o blog</Link>
      </article>
      {related.length>0 && <aside><div className="rounded-2xl border p-6 lg:sticky lg:top-28" style={{borderColor:"var(--border)",background:"var(--surface-solid)"}}>
        <h2 className="mb-5 text-lg font-bold">Artigos relacionados</h2><div className="space-y-5">{related.map(item=><Link key={item.id} href={"/blog/"+item.slug} className="block border-b pb-5 last:border-0 last:pb-0" style={{borderColor:"var(--border)"}}><span className="course-category">{item.categoria}</span><h3 className="mt-2 font-semibold leading-snug">{item.titulo}</h3><span className="mt-2 block text-xs text-[var(--text-muted)]">{readingTime(item.conteudo)} min de leitura</span></Link>)}</div>
      </div></aside>}
    </div></div></section>
  </main>;
}
