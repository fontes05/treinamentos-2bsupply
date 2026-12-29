import type { Metadata } from "next";

import CursosClient, {
  type Treinamento,
  type CategoriaCursos,
} from "./CursosClient";

import { createPublicServerClient } from "@/lib/supabase/public-server";

export const revalidate = 300;

export const metadata: Metadata = {
  title: {
    absolute: "Cursos Online de Compras e Suprimentos | 2BSUPPLY",
  },
  description:
    "Encontre cursos online de Compras, Suprimentos, Strategic Sourcing, negociação, contratos, tributação e inteligência artificial aplicada.",
  alternates: {
    canonical: "https://absuprimentos.com.br/cursos",
  },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    url: "https://absuprimentos.com.br/cursos",
    siteName: "Academia Brasileira de Suprimentos",
    title: "Cursos Online de Compras e Suprimentos | 2BSUPPLY",
    description:
      "Cursos online para desenvolver competências em Compras, Suprimentos e Supply Chain.",
  },
};

type CursosPageProps = {
  searchParams: Promise<{
    categoria?: string | string[];
  }>;
};

export default async function CursosPage({
  searchParams,
}: CursosPageProps) {
  const supabase = createPublicServerClient();
  const { categoria } = await searchParams;
  const categoriaSlug = (
    Array.isArray(categoria) ? categoria[0] : categoria
  )?.trim() || "";

  const { data: categoriasData, error: categoriasError } = await supabase
    .from("treinamentos_categorias")
    .select("id, nome, slug")
    .eq("ativo", true)
    .order("nome", { ascending: true });

  if (categoriasError) {
    console.error("Erro ao carregar categorias:", categoriasError);

    // Sem categorias não é possível aplicar um filtro com segurança.
    // A listagem geral ainda pode funcionar normalmente.
    if (categoriaSlug) {
      return (
        <CursosClient
          treinamentos={[]}
          categoriaSolicitada={categoriaSlug}
          erroInicial="Não foi possível carregar a categoria."
        />
      );
    }
  }

  const categorias: CategoriaCursos[] = categoriasError
    ? []
    : (categoriasData ?? []);

  const categoriaAtiva = categoriaSlug
    ? categorias.find((item) => item.slug === categoriaSlug) ?? null
    : null;

  if (categoriaSlug && !categoriaAtiva) {
    return (
      <CursosClient
        treinamentos={[]}
        categorias={categorias}
        categoriaSolicitada={categoriaSlug}
        categoriaNaoEncontrada
      />
    );
  }

  const propsFiltro = {
    categorias,
    categoriaAtiva,
    categoriaSolicitada: categoriaSlug,
  };

  let query = supabase
    .from("treinamentos_cursos")
    .select(`
      id,
      titulo,
      slug,
      descricao,
      imagem_url,
      destaque,
      nome_botao_curso,
      linha_destaque_card,
      voce_vai_aprender,
      ordem_cursos
    `)
    .eq("status", "publicado");

  if (categoriaAtiva) {
    query = query.eq("categoria_id", categoriaAtiva.id);
  }

  const { data, error } = await query
    .order("ordem_cursos", { ascending: true })
    .order("titulo", { ascending: true });

  if (error) {
    console.error("Erro ao carregar treinamentos:", error);

    return (
      <CursosClient
        {...propsFiltro}
        treinamentos={[]}
        erroInicial="Não foi possível carregar os treinamentos."
      />
    );
  }

  return (
    <CursosClient
      {...propsFiltro}
      treinamentos={(data ?? []) as Treinamento[]}
    />
  );
}
