import {
  createServerClient,
} from "@supabase/ssr";

import {
  NextResponse,
  type NextRequest,
} from "next/server";

import {
  hasPermission,
  moduleForAdminPath,
  normalizePermissions,
} from "@/lib/admin/permissions";

/* =========================================================
   TIPOS
========================================================= */

type RedirectStatus =
  | 301
  | 302
  | 307
  | 308;

type RedirectRow = {
  destino: string;
  tipo: number;
};

/* =========================================================
   NORMALIZAR URL
========================================================= */

function normalizarPath(
  pathname: string
) {
  if (pathname === "/") {
    return "/";
  }

  return pathname.replace(
    /\/+$/,
    ""
  );
}

/* =========================================================
   PROXY
========================================================= */

export async function proxy(
  request: NextRequest
) {
  let supabaseResponse =
    NextResponse.next({
      request,
    });

  /* =======================================================
     SUPABASE
  ======================================================= */

  const supabase =
    createServerClient(
      process.env
        .NEXT_PUBLIC_SUPABASE_URL!,
      process.env
        .NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },

          setAll(
            cookiesToSet
          ) {
            cookiesToSet.forEach(
              ({
                name,
                value,
              }) => {
                request.cookies.set(
                  name,
                  value
                );
              }
            );

            supabaseResponse =
              NextResponse.next({
                request,
              });

            cookiesToSet.forEach(
              ({
                name,
                value,
                options,
              }) => {
                supabaseResponse.cookies.set(
                  name,
                  value,
                  options
                );
              }
            );
          },
        },
      }
    );

  const pathname =
    normalizarPath(
      request.nextUrl.pathname
    );

  /* =======================================================
     1. REDIRECIONAMENTOS PÚBLICOS

     Não rodamos em:
     /admin
     /api
  ======================================================= */

  const deveVerificarRedirect =
    !pathname.startsWith(
      "/admin"
    ) &&
    !pathname.startsWith(
      "/api"
    );

  if (
    deveVerificarRedirect &&
    (
      request.method ===
        "GET" ||
      request.method ===
        "HEAD"
    )
  ) {
    try {
      const {
        data:
          redirectData,
        error:
          redirectError,
      } =
        await supabase
          .from(
            "treinamentos_redirects"
          )
          .select(
            "destino, tipo"
          )
          .eq(
            "origem",
            pathname
          )
          .eq(
            "ativo",
            true
          )
          .maybeSingle();

      if (
        !redirectError &&
        redirectData
      ) {
        const redirect =
          redirectData as RedirectRow;

        /* ===============================================
           SEGURANÇA:
           somente destinos internos
        =============================================== */

        if (
          redirect.destino.startsWith(
            "/"
          )
        ) {
          const destinoUrl =
            new URL(
              redirect.destino,
              request.url
            );

          /* =============================================
             PRESERVAR QUERY STRING / UTM

             Ex.:
             /url-antiga?utm_source=instagram

             vira:
             /url-nova?utm_source=instagram
          ============================================= */

          request.nextUrl.searchParams.forEach(
            (
              value,
              key
            ) => {
              if (
                !destinoUrl.searchParams.has(
                  key
                )
              ) {
                destinoUrl.searchParams.set(
                  key,
                  value
                );
              }
            }
          );

          /* =============================================
             EVITAR LOOP
          ============================================= */

          const destinoPath =
            normalizarPath(
              destinoUrl.pathname
            );

          if (
            destinoPath !==
            pathname
          ) {
            const status:
              RedirectStatus =
              redirect.tipo ===
                302 ||
              redirect.tipo ===
                307 ||
              redirect.tipo ===
                308
                ? redirect.tipo
                : 301;

            return NextResponse.redirect(
              destinoUrl,
              status
            );
          }
        }
      }
    } catch (error) {
      console.error(
        "Erro ao verificar redirecionamento:",
        error
      );

      /*
       * Se houver problema no Supabase,
       * não derrubamos o site.
       */
    }
  }

  /* =======================================================
     2. FORA DO /ADMIN

     Depois de verificar redirects,
     não precisamos validar login.
  ======================================================= */

  const isAdminRoute =
    pathname ===
      "/admin" ||
    pathname.startsWith(
      "/admin/"
    );

  if (!isAdminRoute) {
    return supabaseResponse;
  }

  /* =======================================================
     3. PROTEÇÃO DO ADMIN
  ======================================================= */

  const isLoginPage = pathname === "/admin/login";
  const isPasswordSetupPage = pathname === "/admin/definir-senha";
  const isAuthCallbackPage = pathname === "/admin/auth/confirm";
  const isPublicAuthPage = isLoginPage || isPasswordSetupPage || isAuthCallbackPage;
  if (isAuthCallbackPage || isPasswordSetupPage) {
    supabaseResponse.headers.set("Cache-Control", "no-store");
    supabaseResponse.headers.set("Referrer-Policy", "no-referrer");
    return supabaseResponse;
  }

  /* =======================================================
     VERIFICAR AUTENTICAÇÃO
  ======================================================= */

  const {
    data: claimsData,
    error: claimsError,
  } =
    await supabase.auth.getClaims();

  const userId =
    claimsData?.claims?.sub;

  supabaseResponse.headers.set("Cache-Control", "private, no-store");

  const adminRedirect = (destination: string, error?: string) => {
    const url = request.nextUrl.clone();
    url.pathname = destination;
    url.search = "";
    if (error) url.searchParams.set("erro", error);
    const response = NextResponse.redirect(url);
    response.headers.set("Cache-Control", "private, no-store");
    supabaseResponse.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
    return response;
  };

  /* =======================================================
     NÃO ESTÁ AUTENTICADO
  ======================================================= */

  if (
    claimsError ||
    !userId
  ) {
    /*
     * Login é público.
     */
    if (isPublicAuthPage) {
      return supabaseResponse;
    }

    const loginUrl =
      request.nextUrl.clone();

    loginUrl.pathname =
      "/admin/login";

    loginUrl.search = "";

    loginUrl.searchParams.set(
      "next",
      `${request.nextUrl.pathname}${request.nextUrl.search}`
    );

    const redirectResponse =
      NextResponse.redirect(
        loginUrl
      );

    supabaseResponse.cookies
      .getAll()
      .forEach(
        (cookie) => {
          redirectResponse.cookies.set(
            cookie
          );
        }
      );

    return redirectResponse;
  }

  /* =======================================================
     USUÁRIO LOGADO
     VERIFICAR ADMIN
  ======================================================= */

  const { data: profile, error: profileError } = await supabase
    .from("treinamentos_admin_profiles")
    .select("status, permissions")
    .eq("id", userId)
    .maybeSingle();

  if (!profileError && profile) {
    const permissions = normalizePermissions(profile.permissions);
    const home = hasPermission(permissions, "dashboard", "view") ? "/admin" : "/admin/meu-perfil";
    if (isLoginPage) {
      return profile.status === "active" ? adminRedirect(home) : supabaseResponse;
    }

    const requiredModule = moduleForAdminPath(pathname);
    const allowed =
      profile.status === "active" &&
      (!requiredModule || hasPermission(permissions, requiredModule, "view"));

    if (!allowed) {
      return profile.status === "active"
        ? adminRedirect(home, "sem-permissao")
        : adminRedirect("/admin/login", profile.status === "invited" ? "convite-pendente" : "conta-inativa");
    }

    return supabaseResponse;
  }

  return isLoginPage ? supabaseResponse : adminRedirect("/admin/login", "sem-acesso");
}

/* =========================================================
   MATCHER

   Agora o proxy precisa enxergar também URLs públicas
   para poder aplicar os redirects.

   Ignoramos:
   - APIs
   - arquivos internos Next
   - imagens
   - fontes
   - css/js
   - arquivos estáticos
========================================================= */

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|woff|woff2|ttf|eot)$).*)",
  ],
};
