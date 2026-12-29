"use client";

import Image from "next/image";

import type { MouseEvent } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import {
  ArrowRight,
  BookOpen,
} from "lucide-react";

import {
  registrarEventoTreinamento,
} from "@/lib/training-analytics";

import SiteHeader from "@/components/site/SiteHeader";
import SiteFooter from "@/components/site/SiteFooter";

/* =========================================================
   TIPOS
========================================================= */

export type Treinamento = {
  id: string;
  titulo: string;
  slug: string;
  descricao: string | null;
  imagem_url: string | null;
  destaque: boolean;
  nome_botao_curso: string | null;
  linha_destaque_card: string | null;
  voce_vai_aprender: string[] | null;
  ordem_cursos: number;
};

/* =========================================================
   PAGE
========================================================= */

export type CategoriaCursos = {
  id: number;
  nome: string;
  slug: string;
};

type CursosClientProps = {
  treinamentos: Treinamento[];
  categorias?: CategoriaCursos[];
  categoriaAtiva?: CategoriaCursos | null;
  categoriaSolicitada?: string;
  categoriaNaoEncontrada?: boolean;
  erroInicial?: string;
};

export default function CursosClient({
  treinamentos,
  categorias = [],
  categoriaAtiva = null,
  categoriaSolicitada = "",
  categoriaNaoEncontrada = false,
  erroInicial = "",
}: CursosClientProps) {
  const router = useRouter();
  const erro = erroInicial;

  /* =======================================================
     CLIQUE NO CURSO + ANALYTICS
  ======================================================= */

  async function handleCursoClick(
    event: MouseEvent<HTMLAnchorElement>,
    curso: Treinamento,
  ) {
    /*
     * Ctrl/Cmd/Shift continuam permitindo
     * abrir em outra aba normalmente.
     */
    if (
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0
    ) {
      void registrarEventoTreinamento({
        slug: curso.slug,
        titulo: curso.titulo,
        evento: "curso_click",
        origem: "/cursos",
      });

      return;
    }

    /*
     * No clique normal aguardamos o Supabase
     * registrar antes da navegação.
     */
    event.preventDefault();

    await registrarEventoTreinamento({
      slug: curso.slug,
      titulo: curso.titulo,
      evento: "curso_click",
      origem: "/cursos",
    });

    router.push(
      `/cursos/${curso.slug}`,
    );
  }

  return (
    <main>

      {/* =====================================================
          HEADER
      ====================================================== */}

      <SiteHeader />

      {/* =====================================================
          CABEÇALHO DA PÁGINA
      ====================================================== */}

      <section
        style={{
          paddingTop:
            "80px",
          paddingBottom:
            "55px",
        }}
      >
        <div className="container">

          <span className="section-kicker">
            2BSUPPLY ACADEMY
          </span>

          <h1
            style={{
              marginTop:
                "14px",
              fontSize:
                "clamp(28px, 4vw, 44px)",
              lineHeight:
                "1.05",
              maxWidth:
                "850px",
              fontWeight:
                "750",
            }}
          >
            {categoriaAtiva
              ? `Cursos de ${categoriaAtiva.nome}`
              : categoriaNaoEncontrada
                ? "Categoria não encontrada"
                : categoriaSolicitada
                  ? "Treinamentos"
                  : "Todos os treinamentos"}
          </h1>

          <p
            style={{
              marginTop:
                "10px",
              fontWeight:
                "400",
              fontSize:
                "17px",
              lineHeight:
                "1.7",
              opacity:
                0.72,
            }}
          >
            {categoriaAtiva
              ? `Conheça os treinamentos de ${categoriaAtiva.nome} e desenvolva novas competências profissionais.`
              : "Encontre o treinamento ideal para desenvolver competências estratégicas em Compras, Suprimentos e Supply Chain."}
          </p>

          {(categorias.length > 0 || categoriaSolicitada) && (
            <nav
              aria-label="Filtrar treinamentos por categoria"
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "10px",
                marginTop: "24px",
              }}
            >
              {[
                { nome: "Todos", slug: "", id: "todos" },
                ...categorias,
              ].map((item) => {
                const ativo = item.slug === categoriaSolicitada;

                return (
                  <Link
                    key={item.id}
                    href={
                      item.slug
                        ? `/cursos?categoria=${encodeURIComponent(item.slug)}`
                        : "/cursos"
                    }
                    aria-current={ativo ? "page" : undefined}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      minHeight: "42px",
                      padding: "9px 16px",
                      borderRadius: "8px",
                      border: ativo
                        ? "1px solid #8be044"
                        : "1px solid rgba(148, 163, 184, 0.24)",
                      background: ativo ? "#8be044" : "#111c29",
                      color: ativo ? "#082032" : "#e2e8f0",
                      fontSize: "14px",
                      fontWeight: 650,
                      textDecoration: "none",
                    }}
                  >
                    {item.nome}
                  </Link>
                );
              })}
            </nav>
          )}

          {categoriaAtiva && !erro && (
            <p
              style={{
                marginTop: "16px",
                color: "#b9c9dc",
                fontSize: "14px",
              }}
            >
              {treinamentos.length === 1
                ? "1 treinamento encontrado"
                : `${treinamentos.length} treinamentos encontrados`}
            </p>
          )}

        </div>
      </section>

{/* =====================================================
    TREINAMENTOS
===================================================== */}

<section className="section courses-section todos">
  <div className="container">

    {/* ERRO */}

    {erro && (
      <div
        style={{
          minHeight: "300px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          gap: "15px",
        }}
      >
        <BookOpen size={36} />

        <h2>
          Não foi possível carregar os treinamentos
        </h2>

        <p
          style={{
            opacity: 0.7,
          }}
        >
          {erro}
        </p>
      </div>
    )}

    {/* NENHUM CURSO */}

    {!erro &&
      treinamentos.length === 0 && (
        <div
          style={{
            minHeight: "300px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            gap: "15px",
          }}
        >
          <BookOpen size={38} />

          <h2>
            {categoriaNaoEncontrada
              ? "Esta categoria não está disponível"
              : categoriaAtiva
                ? "Nenhum treinamento nesta categoria"
                : "Nenhum treinamento publicado"}
          </h2>

          <p
            style={{
              opacity: 0.7,
            }}
          >
            {categoriaNaoEncontrada
              ? "Escolha outra categoria ou consulte todos os treinamentos."
              : "Novos treinamentos serão disponibilizados em breve."}
          </p>

          {categoriaSolicitada && (
            <Link href="/cursos" className="primary-button">
              Ver todos os treinamentos
              <ArrowRight size={18} />
            </Link>
          )}
        </div>
      )}

    {/* GRID */}

    {!erro &&
      treinamentos.length > 0 && (
        <div className="courses-grid todostreinamentos">

          {treinamentos.map(
            (
              curso,
              index,
            ) => {
              const itensAprendizado =
                Array.isArray(
                  curso.voce_vai_aprender,
                )
                  ? curso.voce_vai_aprender
                      .filter(
                        (
                          item,
                        ): item is string =>
                          typeof item ===
                            "string" &&
                          item.trim().length >
                            0,
                      )
                      .slice(
                        0,
                        6,
                      )
                  : [];

              return (
                <Link
                  key={curso.id}
                  href={`/cursos/${curso.slug}`}
                  className="course-card"
                  onClick={(
                    event,
                  ) =>
                    handleCursoClick(
                      event,
                      curso,
                    )
                  }
                >

                  {/* CAPA */}

                  <div
                    className={`course-cover course-cover-${
                      (index % 6) + 1
                    }`}
                    style={
                      curso.imagem_url
                        ? {
                            backgroundImage: `
                              linear-gradient(
                                180deg,
                                rgba(10, 15, 25, 0.05) 0%,
                                rgba(10, 15, 25, 0.45) 100%
                              ),
                              url("${curso.imagem_url}")
                            `,
                            backgroundSize:
                              "cover",
                            backgroundPosition:
                              "center",
                          }
                        : undefined
                    }
                  >

                    {!curso.imagem_url && (
                      <div className="course-visual-icon">
                        {getIniciais(
                          curso.titulo,
                        )}
                      </div>
                    )}

                    <div className="course-pattern" />

                    {curso.destaque && (
                      <span className="course-tag">
                        DESTAQUE
                      </span>
                    )}
                  </div>

                  {/* CONTEÚDO */}

                  <div className="course-content">

                    <div className="course-category">
                      {curso.linha_destaque_card?.trim() ||
                        "Treinamento"}
                    </div>

                    <h3>
                      {curso.titulo}
                    </h3>

                    <p>
                      {curso.descricao ||
                        "Conheça este treinamento e desenvolva novas competências para sua carreira profissional."}
                    </p>

                    {itensAprendizado.length >
                      0 && (
                      <div
                        style={{
                          marginTop:
                            "18px",
                          paddingTop:
                            "16px",
                          borderTop:
                            "1px solid rgba(148, 163, 184, 0.18)",
                        }}
                      >
                        <strong
                          style={{
                            display:
                              "block",
                            marginBottom:
                              "10px",
                            color:
                              "#ffffff",
                            fontSize:
                              "14px",
                            fontWeight:
                              700,
                            lineHeight:
                              1.3,
                          }}
                        >
                          Você vai aprender
                        </strong>

                        <div
                          style={{
                            display:
                              "grid",
                            gap:
                              "7px",
                          }}
                        >
                          {itensAprendizado.map(
                            (
                              item,
                              itemIndex,
                            ) => (
                              <div
                                key={`${curso.id}-aprendizado-${itemIndex}`}
                                style={{
                                  display:
                                    "flex",
                                  alignItems:
                                    "flex-start",
                                  gap:
                                    "8px",
                                }}
                              >
                                <span
                                  style={{
                                    display:
                                      "inline-flex",
                                    alignItems:
                                      "center",
                                    justifyContent:
                                      "center",
                                    width:
                                      "17px",
                                    height:
                                      "17px",
                                    marginTop:
                                      "1px",
                                    flex:
                                      "0 0 17px",
                                    borderRadius:
                                      "999px",
                                    background:
                                      "#8be044",
                                    color:
                                      "#082032",
                                  }}
                                  aria-hidden="true"
                                >
                                  <svg
                                    viewBox="0 0 20 20"
                                    style={{
                                      width:
                                        "11px",
                                      height:
                                        "11px",
                                      fill:
                                        "none",
                                      stroke:
                                        "currentColor",
                                      strokeWidth:
                                        2.4,
                                      strokeLinecap:
                                        "round",
                                      strokeLinejoin:
                                        "round",
                                    }}
                                  >
                                    <path d="M5 10.5 8.2 13.5 15 6.8" />
                                  </svg>
                                </span>

                                <span
                                  style={{
                                    color:
                                      "#b9c9dc",
                                    fontSize:
                                      "12px",
                                    lineHeight:
                                      1.4,
                                  }}
                                >
                                  {item}
                                </span>
                              </div>
                            ),
                          )}
                        </div>
                      </div>
                    )}

                    <div className="course-bottom">

                      <span>
                        {curso.nome_botao_curso?.trim() ||
                          "Conhecer treinamento"}
                      </span>

                      <ArrowRight
                        size={18}
                      />

                    </div>

                  </div>
                </Link>
              );
            },
          )}

        </div>
      )}

  </div>
</section>

      {/* =====================================================
          CTA
      ====================================================== */}

      <section className="section company-section todoscta">
  <div className="container">
    <div className="company-box">
      <div className="company-content">
        <span className="section-kicker">
          TREINAMENTOS IN COMPANY
        </span>

        <h2>
          Precisa desenvolver sua equipe?
        </h2>

        <p>
          Conheça nossos programas personalizados
          para empresas e equipes de Compras,
          Suprimentos e Supply Chain.
        </p>

        <Link
  href="https://api.whatsapp.com/send?phone=5521999792912" target="_blank"
  className="primary-button"
>
  <svg
    viewBox="0 0 32 32"
    aria-hidden="true"
    style={{
      width: "20px",
      height: "20px",
      fill: "currentColor",
      stroke: "none",
      flexShrink: 0,
    }}
  >
    <path d="M16.01 3C8.83 3 3 8.72 3 15.78c0 2.25.6 4.45 1.74 6.39L3 28.5l6.53-1.7a13.1 13.1 0 0 0 6.47 1.68h.01C23.19 28.48 29 22.76 29 15.7 29 8.65 23.19 3 16.01 3Zm0 23.32a10.9 10.9 0 0 1-5.56-1.5l-.4-.24-3.88 1.01 1.04-3.75-.26-.39a10.55 10.55 0 0 1-1.7-5.67c0-5.84 4.83-10.59 10.77-10.59 5.93 0 10.75 4.75 10.75 10.59 0 5.83-4.82 10.54-10.76 10.54Zm5.9-7.92c-.32-.16-1.91-.93-2.21-1.04-.3-.11-.52-.16-.74.16-.22.32-.85 1.04-1.04 1.25-.19.21-.38.24-.71.08-.32-.16-1.36-.49-2.59-1.57-.96-.84-1.61-1.88-1.8-2.2-.19-.32-.02-.49.14-.65.15-.14.32-.37.49-.56.16-.19.22-.32.32-.53.11-.21.05-.4-.03-.56-.08-.16-.74-1.76-1.01-2.41-.27-.64-.54-.55-.74-.56h-.63c-.22 0-.57.08-.87.4-.3.32-1.15 1.12-1.15 2.73 0 1.61 1.19 3.16 1.35 3.38.16.21 2.34 3.51 5.67 4.92.79.34 1.41.54 1.89.69.79.25 1.52.21 2.09.13.64-.09 1.91-.77 2.18-1.51.27-.75.27-1.39.19-1.52-.08-.13-.3-.21-.62-.37Z" />
  </svg>

  Falar com um especialista
</Link>
      </div>

      <div className="company-image-wrapper">
        <Image
          src="/reuniao-estrategica-com-dashboard-global.png"
          alt="Equipe em reunião estratégica de supply chain"
          width={900}
          height={600}
          className="company-image"
        />
      </div>
    </div>
  </div>
</section>

      {/* =====================================================
          FOOTER
      ====================================================== */}

      <SiteFooter />

    </main>
  );
}

/* =========================================================
   HELPERS
========================================================= */

function getIniciais(
  titulo: string,
) {
  return titulo
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map(
      (palavra) =>
        palavra[0],
    )
    .join("")
    .toUpperCase();
}
