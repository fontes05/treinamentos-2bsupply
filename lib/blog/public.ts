import { cache } from "react";
import { createPublicServerClient } from "@/lib/supabase/public-server";
import { BLOG_FIELDS, type BlogPost } from "./types";

export async function getPublishedPosts() {
  const db = createPublicServerClient();
  const { data, error } = await db.from("treinamentos_blog_posts")
    .select(BLOG_FIELDS).eq("status","publicado").order("published_at",{ascending:false});
  if (error) throw new Error("Não foi possível carregar os artigos.");
  return (data ?? []) as BlogPost[];
}

export const getPublishedPost = cache(async (slug: string) => {
  const db = createPublicServerClient();
  const { data, error } = await db.from("treinamentos_blog_posts")
    .select(BLOG_FIELDS).eq("status","publicado").eq("slug",slug).maybeSingle();
  if (error) throw new Error("Não foi possível carregar o artigo.");
  return data as BlogPost | null;
});
