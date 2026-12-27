import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import {
  createClient as createSupabaseClient,
} from "@supabase/supabase-js";

import TreinamentoClient from "./TreinamentoClient";

/* =========================================================
   CONFIGURAÇÃO
========================================================= */

const SITE_URL =
  "https://absuprimentos.com.br";

const SITE_NAME =
  "Academia Brasileira de Suprimentos";

const SEO_BRAND =
  "2BSUPPLY";

const SEO_TITLE_MAX_LENGTH =
  60;

export const dynamic =
  "force-dynamic";

/* =========================================================
   TIPOS
========================================================= */

type CursoSeo = {
  titulo: string;
  slug: string;

  descricao:
    | string
    | null;

  seo_titulo:
    | string
    | null;

  seo_descricao:
    | string
    | null;

  seo_palavra_chave:
    | string
    | null;

  imagem_url:
    | string
    | null;

  preco_para:
    | number
    | null;

  link_inscricao:
    | string
    | null;

  botao_compra_html:
    | string
    | null;

  status:
    | string
    | null;
};

type PageProps = {
  params: Promise<{
    slug: string;
  }>;
};

/* =========================================================
   SUPABASE
========================================================= */

function getSupabase() {
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL;

  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    throw new Error(
      "Configuração do Supabase ausente: confira a URL e a chave pública na Vercel."
    );
  }

  return createSupabaseClient(
    supabaseUrl,
    supabaseKey,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    }
  );
}

/* =========================================================
   BUSCAR CURSO
========================================================= */

const getCursoSeo = cache(
  async (
    slug: string,
  ): Promise<CursoSeo | null> => {
    const supabase =
      getSupabase();

    if (!supabase) {
      return null;
    }

    const {
      data,
      error,
    } = await supabase
      .from(
        "treinamentos_cursos",
      )
      .select(`
        titulo,
        slug,
        descricao,
        seo_titulo,
        seo_descricao,
        seo_palavra_chave,
        imagem_url,
        preco_para,
        link_inscricao,
        botao_compra_html,
        status
      `)
      .eq(
        "slug",
        slug,
      )
      .eq(
        "status",
        "publicado",
      )
      .maybeSingle();

    if (error) {
      console.error(
        "Erro ao carregar SEO do treinamento:",
        error,
      );

      throw new Error(
        "Não foi possível carregar o treinamento.",
      );
    }

    return data as CursoSeo | null;
  },
);

/* =========================================================
   HELPERS
========================================================= */

function limparTexto(
  value:
    | string
    | null
    | undefined,
) {
  if (!value) {
    return "";
  }

  return value
    .replace(
      /<[^>]*>/g,
      " ",
    )
    .replace(
      /\s+/g,
      " ",
    )
    .trim();
}

function limitarTexto(
  value: string,
  limite: number,
) {
  if (
    value.length <=
    limite
  ) {
    return value;
  }

  return `${value
    .slice(
      0,
      Math.max(
        0,
        limite - 1,
      ),
    )
    .trim()}…`;
}

function criarTituloSeo(
  value: string,
) {
  const suffix =
    ` | ${SEO_BRAND}`;

  const base = limparTexto(
    value,
  )
    .replace(
      /(?:\s*[|–-]\s*2BSUPPLY)+\s*$/i,
      "",
    )
    .trim();

  const limiteBase =
    SEO_TITLE_MAX_LENGTH -
    suffix.length;

  if (
    base.length <=
    limiteBase
  ) {
    return `${base}${suffix}`;
  }

  const tituloPrincipal =
    base
      .split(
        /\s*[|–]\s*/,
      )[0]
      .trim();

  const baseParaLimitar =
    tituloPrincipal.length <=
    limiteBase
      ? tituloPrincipal
      : base;

  if (
    baseParaLimitar.length <=
    limiteBase
  ) {
    return `${baseParaLimitar}${suffix}`;
  }

  const recorte = baseParaLimitar.slice(
    0,
    limiteBase + 1,
  );

  const ultimoEspaco =
    recorte.lastIndexOf(" ");

  const baseLimitadaInicial =
    ultimoEspaco > 0
      ? recorte.slice(
          0,
          ultimoEspaco,
        )
      : baseParaLimitar.slice(
          0,
          limiteBase,
        );

  const baseLimitada =
    baseLimitadaInicial
      .replace(
        /\s*[|–-]+\s*$/,
        "",
      )
      .replace(
        /\s+(?:e|de|da|do|das|dos|em|para|com)$/i,
        "",
      )
      .trim();

  return `${baseLimitada}${suffix}`;
}

/* =========================================================
   PEGAR URL DO HTML HOTMART
========================================================= */

function extrairUrlBotaoCompra(
  html:
    | string
    | null
    | undefined,
) {
  if (!html) {
    return null;
  }

  const href =
    html.match(
      /href\s*=\s*["']([^"']+)["']/i,
    );

  if (!href?.[1]) {
    return null;
  }

  return href[1]
    .replace(
      /&amp;/g,
      "&",
    )
    .trim();
}

/* =========================================================
   METADATA / SEO
========================================================= */

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const {
    slug,
  } = await params;

  const curso =
    await getCursoSeo(
      slug,
    );

  const canonicalUrl =
    `${SITE_URL}/cursos/${encodeURIComponent(
      slug,
    )}`;

  if (!curso) {
    return {
      title: {
        absolute:
          `Treinamento não encontrado | ${SEO_BRAND}`,
      },

      description:
        "O treinamento informado não está disponível.",

      alternates: {
        canonical:
          canonicalUrl,
      },

      robots: {
        index: false,
        follow: false,
      },
    };
  }

  const titulo = criarTituloSeo(
    limparTexto(
      curso.seo_titulo,
    ) ||
      limparTexto(
        curso.titulo,
      ),
  );

  const descricaoBase =
    limparTexto(
      curso.seo_descricao,
    ) ||
    limparTexto(
      curso.descricao,
    ) ||
    `Conheça o treinamento ${curso.titulo} da ${SITE_NAME}.`;

  const descricao =
    limitarTexto(
      descricaoBase,
      160,
    );

  const imagem = curso.imagem_url ? URL.parse(curso.imagem_url, SITE_URL)?.href : undefined;

  const palavraChave =
    limparTexto(
      curso.seo_palavra_chave,
    );

  return {
    title: {
      absolute:
        titulo,
    },

    description:
      descricao,

    keywords:
      palavraChave
        ? [
            palavraChave,
          ]
        : undefined,

    alternates: {
      canonical:
        canonicalUrl,
    },

    openGraph: {
      type:
        "website",

      locale:
        "pt_BR",

      url:
        canonicalUrl,

      siteName:
        SITE_NAME,

      title:
        titulo,

      description:
        descricao,

      images:
        imagem
          ? [
              {
                url:
                  imagem,

                alt:
                  curso.titulo,
              },
            ]
          : undefined,
    },

    twitter: {
      card:
        imagem
          ? "summary_large_image"
          : "summary",

      title:
        titulo,

      description:
        descricao,

      images:
        imagem
          ? [
              imagem,
            ]
          : undefined,
    },

    robots: {
      index: true,
      follow: true,

      googleBot: {
        index: true,
        follow: true,

        "max-image-preview":
          "large",

        "max-snippet":
          -1,

        "max-video-preview":
          -1,
      },
    },
  };
}

/* =========================================================
   PAGE
========================================================= */

export default async function TreinamentoPage({
  params,
}: PageProps) {
  const {
    slug,
  } = await params;

  const curso =
    await getCursoSeo(
      slug,
    );

  if (!curso) {
    notFound();
  }

  const canonicalUrl =
    `${SITE_URL}/cursos/${encodeURIComponent(
      slug,
    )}`;

  /* =======================================================
     BOTÃO DE COMPRA
  ======================================================= */

  /*
   * PRIORIDADE:
   *
   * 1. HTML Hotmart
   * 2. Link normal do curso
   */

  /*
   * O HTML salvo no Admin é usado COMPLETO.
   *
   * Não extraímos o link e não reconstruímos o botão.
   * Se existir HTML, ele terá prioridade sobre link_inscricao.
   */
  const botaoCompraHtml =
    curso.botao_compra_html?.trim() ||
    null;

  /*
   * URL da oferta para Schema.org.
   *
   * Se existe Hotmart, usamos a URL que está
   * dentro do botão Hotmart.
   *
   * Caso contrário usamos link_inscricao.
   */
  const urlBotaoHotmart =
    extrairUrlBotaoCompra(
      botaoCompraHtml,
    );

  const urlOferta =
    urlBotaoHotmart ||
    curso.link_inscricao ||
    canonicalUrl;

  /* =======================================================
     SCHEMA.ORG
  ======================================================= */

  const schema =
    curso
      ? {
          "@context":
            "https://schema.org",

          "@type":
            "Course",

          name:
            curso.titulo,

          description:
            limparTexto(
              curso.seo_descricao,
            ) ||
            limparTexto(
              curso.descricao,
            ) ||
            `Treinamento ${curso.titulo}`,

          url:
            canonicalUrl,

          ...(curso.imagem_url
            ? {
                image: URL.parse(curso.imagem_url, SITE_URL)?.href,
              }
            : {}),

          provider: {
            "@type":
              "Organization",

            name:
              SITE_NAME,

            url:
              SITE_URL,
          },

          ...(curso.preco_para != null
            ? {
                offers: {
                  "@type":
                    "Offer",

                  priceCurrency:
                    "BRL",

                  price:
                    String(
                      curso.preco_para,
                    ),

                  url:
                    urlOferta,

                  availability:
                    "https://schema.org/InStock",
                },
              }
            : {}),
        }
      : null;

  return (
    <>
      {/* ===============================================
          SCHEMA.ORG
      =============================================== */}

      {schema && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html:
              JSON.stringify(
                schema,
              ).replace(
                /</g,
                "\\u003c",
              ),
          }}
        />
      )}

      {/* ===============================================
          PÁGINA DO TREINAMENTO
      =============================================== */}

      <TreinamentoClient
        botaoCompraHtml={
          botaoCompraHtml
        }
      />
    </>
  );
}
