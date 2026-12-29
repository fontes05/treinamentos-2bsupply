import type { MetadataRoute } from "next";

const SITE_URL = "https://absuprimentos.com.br";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: [
          "/",
          "/api/midia/cursos/",
          "/api/midia/professores/",
          "/api/midia/certificados/",
        ],
        disallow: [
          "/admin/",
          "/api/",
        ],
      },
    ],

    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}