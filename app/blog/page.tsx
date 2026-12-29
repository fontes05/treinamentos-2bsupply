import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { getPublishedPosts } from "@/lib/blog/public";
import { formatBlogDate, readingTime } from "@/lib/blog/types";

const SITE = "https://absuprimentos.com.br";
const TITLE = "Blog de Compras, Suprimentos e Supply Chain | 2BSUPPLY";
const DESCRIPTION = "Artigos sobre Compras, Suprimentos, Strategic Sourcing, negociação, gestão de contratos e inteligência artificial aplicada.";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  metadataBase: new URL(SITE), title:{absolute:TITLE}, description:DESCRIPTION,
  alternates:{canonical:SITE+"/blog"},
  openGraph:{type:"website",locale:"pt_BR",url:SITE+"/blog",title:TITLE,description:DESCRIPTION,siteName:"Academia Brasileira de Suprimentos"},
  twitter:{card:"summary",title:TITLE,description:DESCRIPTION},
};

export default async function BlogPage() {
  const posts = await getPublishedPosts();
  const jsonLd = {"@context":"https://schema.org","@type":"Blog",name:TITLE,url:SITE+"/blog",description:DESCRIPTION,inLanguage:"pt-BR",
    publisher:{"@id":SITE+"/#organization"},blogPost:posts.map(p=>({"@type":"BlogPosting",headline:p.titulo,url:SITE+"/blog/"+p.slug,description:p.resumo,datePublished:p.published_at}))};
  return <main>
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(jsonLd).replace(/</g,"\\u003c")}}/>
    <section className="border-b py-14 md:py-20" style={{borderColor:"var(--border)",background:"radial-gradient(ellipse at top right, rgba(34,199,122,.12), transparent 55%)"}}>
      <div className="container">
        <nav aria-label="Breadcrumb" className="mb-8 text-sm text-[var(--text-soft)]"><Link href="/">Início</Link><span className="mx-3">/</span><span>Blog</span></nav>
        <span className="section-kicker">Conhecimento e desenvolvimento</span>
        <h1 className="mt-4 max-w-4xl text-3xl font-bold leading-tight md:text-5xl">Blog de Compras, <span className="bg-clip-text text-transparent" style={{backgroundImage:"var(--text-gradient)"}}>Suprimentos e Supply Chain</span></h1>
        <p className="mt-5 max-w-3xl text-base leading-relaxed text-[var(--text-soft)] md:text-lg">Conteúdos, tendências e boas práticas para profissionais de Compras e Suprimentos.</p>
      </div>
    </section>
    <section className="section"><div className="container">
      <div className="section-header"><div><h2>Últimos artigos</h2></div></div>
      {!posts.length && <p className="text-[var(--text-soft)]">Novos artigos serão publicados em breve.</p>}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
        {posts.map(p=><article key={p.id} className="course-card">
          <Link href={"/blog/"+p.slug} aria-label={p.titulo}><div className="relative aspect-video overflow-hidden bg-[#0b1e2c]">
            {p.imagem_url ? <Image src={p.imagem_url} alt={p.titulo} fill unoptimized sizes="(max-width:768px) 100vw, 33vw" className="object-cover"/> :
              <div className="flex h-full items-center justify-center p-8 text-center" style={{background:"linear-gradient(135deg,#296d50,#07111e)"}}><span className="text-2xl font-bold text-white">{p.categoria}</span></div>}
          </div></Link>
          <div className="course-content"><span className="course-category">{p.categoria}</span><h3><Link href={"/blog/"+p.slug}>{p.titulo}</Link></h3><p>{p.resumo}</p>
            <div className="mt-auto mb-4 text-xs text-[var(--text-muted)]">{formatBlogDate(p.published_at)} • {readingTime(p.conteudo)} min de leitura</div>
            <Link className="course-bottom" href={"/blog/"+p.slug}>Ler artigo completo <span aria-hidden>→</span></Link>
          </div>
        </article>)}
      </div>
    </div></section>
    <section className="pb-16"><div className="container"><div className="rounded-2xl border p-8 md:p-12" style={{borderColor:"var(--border)",background:"var(--surface-solid)"}}>
      <div className="flex flex-col items-start justify-between gap-8 md:flex-row md:items-center"><div><h2 className="text-2xl font-bold md:text-3xl">Transforme conhecimento em resultados.</h2><p className="mt-3 text-[var(--text-soft)]">Conheça nossos treinamentos especializados em Compras, Suprimentos e Supply Chain.</p></div><Link href="/cursos" className="primary-button whitespace-nowrap">Conheça nossos cursos →</Link></div>
    </div></div></section>
  </main>;
}
