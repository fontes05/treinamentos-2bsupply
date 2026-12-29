import { blogContentText } from "./content";

export type BlogPost = {
  id: string;
  titulo: string;
  slug: string;
  categoria: string;
  resumo: string;
  conteudo: string;
  imagem_url: string | null;
  autor: string;
  seo_titulo: string | null;
  seo_descricao: string | null;
  status: "rascunho" | "publicado";
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

export const BLOG_FIELDS =
  "id,titulo,slug,categoria,resumo,conteudo,imagem_url,autor,seo_titulo,seo_descricao,status,published_at,created_at,updated_at";

export function slugify(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export function readingTime(value: string) {
  return Math.max(1, Math.ceil(blogContentText(value).trim().split(/\s+/).length / 200));
}

export function formatBlogDate(value: string | null) {
  return value ? new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo", dateStyle: "long",
  }).format(new Date(value)) : "";
}
