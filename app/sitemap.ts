import type { MetadataRoute } from "next";

import { createPublicServerClient } from "@/lib/supabase/public-server";

const SITE_URL = "https://absuprimentos.com.br";

type CursoSitemap = {
  slug: string;
  updated_at: string | null;
};

type BlogSitemap = {
  slug: string;
  updated_at: string | null;
  published_at: string | null;
};

export const revalidate = 300;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const paginasEstaticas: MetadataRoute.Sitemap = [
    {
      url: `${SITE_URL}/`,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${SITE_URL}/cursos`,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/certificacoes`,
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: `${SITE_URL}/blog`,
      changeFrequency: "daily",
      priority: 0.8,
    },
  ];

  const supabase = createPublicServerClient();

  // Busca cursos e artigos em paralelo
  const [resultadoCursos, resultadoBlog] = await Promise.all([
    supabase
      .from("treinamentos_cursos")
      .select("slug, updated_at")
      .eq("status", "publicado")
      .order("slug", { ascending: true }),

    supabase
      .from("treinamentos_blog_posts")
      .select("slug, updated_at, published_at")
      .eq("status", "publicado")
      .lte("published_at", new Date().toISOString())
      .order("published_at", { ascending: false }),
  ]);

  if (resultadoCursos.error) {
    console.error(
      "Erro ao carregar cursos para o sitemap:",
      resultadoCursos.error,
    );
  }

  if (resultadoBlog.error) {
    console.error(
      "Erro ao carregar artigos para o sitemap:",
      resultadoBlog.error,
    );
  }

  const cursos = (
    resultadoCursos.error ? [] : resultadoCursos.data ?? []
  ) as CursoSitemap[];

  const artigos = (
    resultadoBlog.error ? [] : resultadoBlog.data ?? []
  ) as BlogSitemap[];

  // URLs dos cursos publicados
  const paginasCursos: MetadataRoute.Sitemap = cursos.map(
    (curso) => ({
      url: `${SITE_URL}/cursos/${encodeURIComponent(curso.slug)}`,
      ...(curso.updated_at
        ? {
            lastModified: new Date(curso.updated_at),
          }
        : {}),
      changeFrequency: "monthly",
      priority: 0.8,
    }),
  );

  // URLs dos artigos publicados
  const paginasBlog: MetadataRoute.Sitemap = artigos.map(
    (artigo) => {
      const ultimaAtualizacao =
        artigo.updated_at || artigo.published_at;

      return {
        url: `${SITE_URL}/blog/${encodeURIComponent(artigo.slug)}`,
        ...(ultimaAtualizacao
          ? {
              lastModified: new Date(ultimaAtualizacao),
            }
          : {}),
        changeFrequency: "weekly",
        priority: 0.7,
      };
    },
  );

  return [
    ...paginasEstaticas,
    ...paginasCursos,
    ...paginasBlog,
  ];
}