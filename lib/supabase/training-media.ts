import type { SupabaseClient } from "@supabase/supabase-js";

export const trainingMediaBucket = "treinamentos-privado";
export const trainingMediaTypes = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  svg: "image/svg+xml",
} as const;

export async function uploadTrainingMedia(
  supabase: SupabaseClient,
  file: File,
  folder: "cursos" | "professores" | "certificados" | "categorias",
) {
  const extension = Object.entries(trainingMediaTypes)
    .find(([, mime]) => mime === file.type)?.[0];
  if (!extension || (folder === "categorias") !== (extension === "svg")) {
    throw new Error("Formato do arquivo inválido.");
  }

  const path = `${folder}/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from(trainingMediaBucket).upload(path, file, {
    contentType: file.type,
    cacheControl: "0",
    upsert: false,
  });
  if (error) throw new Error("Não foi possível enviar o arquivo.");
  return `/api/midia/${path}`;
}