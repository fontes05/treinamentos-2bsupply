
"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

export default function CursoBodyClass() {
  const pathname = usePathname();

  useEffect(() => {
    const partes = pathname.split("/").filter(Boolean);

    if (partes[0] !== "cursos" || partes.length !== 2) {
      return;
    }

    const slug = partes[1];

    // Adiciona as classes ao body
    document.body.classList.add(
      "curso-interno",
      slug
    );

    // Remove ao sair ou mudar de curso
    return () => {
      document.body.classList.remove(
        "curso-interno",
        slug
      );
    };
  }, [pathname]);

  return null;
}
