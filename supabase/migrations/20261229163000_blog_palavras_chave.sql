ALTER TABLE public.treinamentos_blog_posts
ADD COLUMN IF NOT EXISTS palavras_chave text
CHECK (char_length(palavras_chave) <= 500);