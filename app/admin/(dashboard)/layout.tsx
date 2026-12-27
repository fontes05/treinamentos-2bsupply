"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import {
  BookOpen,
  ChartNoAxesCombined,
  ChevronDown,
  CircleDollarSign,
  FileText,
  GraduationCap,
  ImageIcon,
  KeyRound,
  LayoutDashboard,
  Link2,
  ListChecks,
  LogOut,
  PlusCircle,
  Search,
  Settings,
  Tags,
  Users,
  UsersRound,
  UserCircle,
  type LucideIcon,
} from "lucide-react";

import {
  hasPermission,
  ROLE_LABELS,
  type AccessRole,
  type AdminModule,
  type PermissionMap,
} from "@/lib/admin/permissions";
import { createClient } from "@/lib/supabase/client";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const menuItems = [
  {
    title: "Categorias",
    href: "/admin/categorias",
    icon: Tags,
    module: "categories",
  },
  {
    title: "Banners",
    href: "/admin/banners",
    icon: ImageIcon,
    module: "banners",
  },
  {
    title: "Depoimentos",
    href: "/admin/depoimentos",
    icon: Users,
    module: "testimonials",
  },
  {
    title: "Inscrições",
    href: "/admin/inscricoes",
    icon: GraduationCap,
    module: "enrollments",
  },
  {
    title: "Relatórios",
    href: "/admin/relatorios",
    icon: ChartNoAxesCombined,
    module: "reports",
  },
  {
    title: "Custos e Rentabilidade",
    href: "/admin/rentabilidade",
    icon: CircleDollarSign,
    module: "profitability",
  },
  {
    title: "Conteúdos",
    href: "/admin/conteudos",
    icon: FileText,
    module: "content",
  },
  {
    title: "Redirecionamentos",
    href: "/admin/redirecionamentos",
    icon: Link2,
    module: "redirects",
  },
  {
    title: "Configurações",
    href: "/admin/configuracoes",
    icon: Settings,
    module: "settings",
  },
];

const seoItems = [
  {
    title: "SEO das páginas",
    href: "/admin/seo/paginas",
    icon: FileText,
  },
  {
    title: "SEO dos cursos",
    href: "/admin/seo/cursos",
    icon: GraduationCap,
  },
  {
    title: "Configurações gerais",
    href: "/admin/seo/configuracoes",
    icon: Settings,
  },
];

function matchesRoute(pathname: string, href: string) {
  if (href === "/admin") {
    return pathname === href;
  }

  return pathname === href || pathname.startsWith(`${href}/`);
}

function MenuLink({
  title,
  href,
  icon: Icon,
  active,
  submenu = false,
}: {
  title: string;
  href: string;
  icon: LucideIcon;
  active: boolean;
  submenu?: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`
        group flex items-center rounded-lg font-medium
        transition-all duration-200
        ${submenu ? "gap-2.5 px-3 py-2.5 text-[13px]" : "gap-3 px-3 py-2.5 text-sm"}
        ${
          active
            ? submenu
              ? "!bg-emerald-100 !text-emerald-800"
              : "bg-emerald-50 !text-emerald-700"
            : submenu
              ? "!text-[#3f3f46] hover:!bg-zinc-100 hover:!text-[#18181b]"
              : "!text-[#52525b] hover:bg-[#ecfdf5] hover:!text-[#00875a]"
        }
      `}
    >
      <Icon
        size={submenu ? 16 : 19}
        strokeWidth={submenu ? 1.8 : 1.7}
        className={
          active
            ? "!text-emerald-600"
            : "!text-[#8b8b97] group-hover:!text-[#009b69]"
        }
      />

      <span>{title}</span>
    </Link>
  );
}

export default function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [profile, setProfile] = useState<{
    full_name: string;
    email: string;
    role: AccessRole;
    permissions: PermissionMap;
  } | null>(null);
  const [profileNotice, setProfileNotice] = useState("");

  useEffect(() => {
    let active = true;
    const reloadRestoredPage = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", reloadRestoredPage);
    const { data: { subscription } } = createClient().auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        setProfile(null);
        window.location.replace("/admin/login");
      }
    });
    fetch("/api/admin/me", { cache: "no-store" })
      .then(async (response) => response.ok ? response.json() : null)
      .then((payload) => {
        if (active && payload?.profile) setProfile(payload.profile);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      subscription.unsubscribe();
      window.removeEventListener("pageshow", reloadRestoredPage);
    };
  }, []);

  const canView = (module: AdminModule) =>
    hasPermission(profile?.permissions, module, "view");

  const requestOwnRecovery = async () => {
    if (!profile?.email) return;
    setProfileNotice("Solicitando link…");
    try {
      const response = await fetch("/api/auth/request-password-reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: profile.email }),
      });
      const payload = await response.json();
      setProfileNotice(response.ok ? payload.message : payload.error ?? "Não foi possível solicitar o link.");
    } catch {
      setProfileNotice("Não foi possível solicitar o link. Tente novamente.");
    }
  };

  const logout = async () => {
    const { error } = await createClient().auth.signOut({ scope: "local" });
    if (error) {
      setProfileNotice("Não foi possível sair. Tente novamente.");
    }
  };

  const treinamentosAberto = matchesRoute(
    pathname,
    "/admin/treinamentos"
  );

  const seoAtivo = matchesRoute(pathname, "/admin/seo");

  // Guarda a escolha de abrir/fechar somente na rota atual.
  // Ao navegar para uma tela de SEO, o submenu abre automaticamente.
  const [seoToggle, setSeoToggle] = useState<{
    pathname: string;
    open: boolean;
  } | null>(null);

  const seoAberto =
    seoToggle?.pathname === pathname
      ? seoToggle.open
      : seoAtivo;

  return (
    <div className="min-h-screen bg-[#f6f7f8]">
      <div className="flex min-h-screen">
        {/* SIDEBAR */}
        <aside className="fixed inset-y-0 left-0 z-40 hidden w-[260px] flex-col border-r border-[#e4e4e7] bg-white lg:flex">
          {/* LOGO */}
          <div className="flex h-[68px] shrink-0 items-center border-b border-[#e4e4e7] px-6">
            <Link
              href="/admin"
              className="flex items-center gap-3"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#009b69] text-white">
                <GraduationCap size={21} strokeWidth={1.8} />
              </div>

              <div>
                <p className="text-sm font-bold leading-none !text-[#09090b]">
                  2BSUPPLY
                </p>

                <p className="mt-1 text-xs !text-[#71717a]">
                  Treinamentos
                </p>
              </div>
            </Link>
          </div>

          {/* MENU */}
          <nav
            aria-label="Menu administrativo"
            className="flex-1 overflow-y-auto px-4 py-6"
          >
            <p className="mb-4 px-3 text-[11px] font-semibold uppercase tracking-wide !text-[#8b8b97]">
              Administração
            </p>

            <div className="space-y-1">
              {canView("dashboard") && <MenuLink
                title="Dashboard"
                href="/admin"
                icon={LayoutDashboard}
                active={pathname === "/admin"}
              />}

              {/* TREINAMENTOS */}
              {canView("trainings") && <div>
                <Link
                  href="/admin/treinamentos"
                  className={`
                    group flex items-center justify-between rounded-lg
                    px-3 py-2.5 text-sm font-medium transition-all
                    ${
                      treinamentosAberto
                        ? "bg-emerald-50 !text-emerald-700"
                        : "!text-[#52525b] hover:bg-[#ecfdf5] hover:!text-[#00875a]"
                    }
                  `}
                >
                  <span className="flex items-center gap-3">
                    <BookOpen
                      size={19}
                      strokeWidth={1.7}
                      className={
                        treinamentosAberto
                          ? "!text-emerald-600"
                          : "!text-[#8b8b97] group-hover:!text-[#009b69]"
                      }
                    />

                    <span>Treinamentos</span>
                  </span>

                  <ChevronDown
                    size={16}
                    className={`
                      transition-transform duration-200
                      ${
                        treinamentosAberto
                          ? "rotate-180 text-emerald-600"
                          : "text-zinc-400"
                      }
                    `}
                  />
                </Link>

                {treinamentosAberto && (
                  <div className="ml-[21px] mt-2 border-l-2 border-zinc-200 pl-3">
                    <div className="space-y-1">
                      <MenuLink
                        title="Criar treinamento"
                        href="/admin/treinamentos/novo"
                        icon={PlusCircle}
                        active={pathname === "/admin/treinamentos/novo"}
                        submenu
                      />

                      <MenuLink
                        title="Ver treinamentos"
                        href="/admin/treinamentos"
                        icon={ListChecks}
                        active={pathname === "/admin/treinamentos"}
                        submenu
                      />
                    </div>
                  </div>
                )}
              </div>}

              {/* RESTANTE DO MENU */}
              {menuItems.filter((item) => canView(item.module as AdminModule)).map((item) => (
                <MenuLink
                  key={item.href}
                  title={item.title}
                  href={item.href}
                  icon={item.icon}
                  active={matchesRoute(pathname, item.href)}
                />
              ))}

              {/* SEO */}
              {canView("seo") && <div>
                <button
                  type="button"
                  aria-expanded={seoAberto}
                  aria-controls="admin-seo-submenu"
                  onClick={() =>
                    setSeoToggle({
                      pathname,
                      open: !seoAberto,
                    })
                  }
                  className={`
                    group flex w-full items-center justify-between
                    rounded-lg px-3 py-2.5 text-left text-sm
                    font-medium transition-all duration-200
                    ${
                      seoAtivo || seoAberto
                        ? "bg-emerald-50 !text-emerald-700"
                        : "!text-[#52525b] hover:bg-[#ecfdf5] hover:!text-[#00875a]"
                    }
                  `}
                >
                  <span className="flex items-center gap-3">
                    <Search
                      size={19}
                      strokeWidth={1.7}
                      className={
                        seoAtivo || seoAberto
                          ? "!text-emerald-600"
                          : "!text-[#8b8b97] group-hover:!text-[#009b69]"
                      }
                    />

                    <span>SEO</span>
                  </span>

                  <ChevronDown
                    size={16}
                    className={`
                      transition-transform duration-200
                      ${
                        seoAberto
                          ? "rotate-180 text-emerald-600"
                          : "text-zinc-400"
                      }
                    `}
                  />
                </button>

                <div
                  id="admin-seo-submenu"
                  hidden={!seoAberto}
                  className="ml-[21px] mt-2 border-l-2 border-zinc-200 pl-3"
                >
                  <div className="space-y-1">
                    {seoItems.map((item) => (
                      <MenuLink
                        key={item.href}
                        title={item.title}
                        href={item.href}
                        icon={item.icon}
                        active={matchesRoute(pathname, item.href)}
                        submenu
                      />
                    ))}
                  </div>
                </div>
              </div>}

              {canView("users") && (
                <MenuLink
                  title="Usuários"
                  href="/admin/usuarios"
                  icon={UsersRound}
                  active={matchesRoute(pathname, "/admin/usuarios")}
                />
              )}
            </div>
          </nav>

          {/* FOOTER SIDEBAR */}
          <div className="shrink-0 border-t border-[#e4e4e7] p-4">
            <div className="rounded-xl bg-[#f8f8f9] p-4">
              <p className="text-sm font-semibold !text-[#18181b]">
                Área Administrativa
              </p>

              <p className="mt-1.5 text-xs leading-relaxed !text-[#71717a]">
                Gerencie treinamentos, inscrições e alunos da plataforma.
              </p>
            </div>
          </div>
        </aside>

        {/* CONTEÚDO */}
        <div className="flex min-h-screen min-w-0 flex-1 flex-col lg:pl-[260px]">
          <header className="sticky top-0 z-30 flex h-[68px] items-center justify-between border-b border-[#e4e4e7] bg-white px-6 lg:px-8">
            <div>
              <p className="text-sm !text-[#71717a]">
                Administração
              </p>

              <h1 className="text-lg font-semibold !text-[#18181b]">
                Treinamentos 2BSUPPLY
              </h1>
            </div>

            <div className="flex items-center gap-3">
              {profileNotice && <p role="status" className="absolute right-4 top-full max-w-xs rounded-md bg-white p-2 text-xs text-emerald-700 shadow">{profileNotice}</p>}
              <div className="hidden text-right sm:block">
                <p className="text-sm font-semibold !text-[#18181b]">
                  {profile?.full_name ?? "Administrador"}
                </p>

                <p className="text-xs !text-[#71717a]">
                  {profile?.email ?? "Carregando…"}
                </p>
              </div>

              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label="Abrir menu do perfil"
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-[#ecfdf5] text-sm font-bold !text-[#00875a] outline-none ring-emerald-500 focus-visible:ring-2"
                >
                  {(profile?.full_name ?? "Administrador").split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="px-2 py-2">
                      <span className="block text-sm text-zinc-900">{profile?.full_name ?? "Administrador"}</span>
                      <span className="mt-0.5 block truncate font-normal text-zinc-500">{profile?.email ?? "Carregando…"}</span>
                      {profile && <span className="mt-0.5 block text-zinc-500">{ROLE_LABELS[profile.role]}</span>}
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => router.push("/admin/meu-perfil")}><UserCircle /> Meu perfil</DropdownMenuItem>
                    <DropdownMenuItem onClick={requestOwnRecovery}><KeyRound /> Alterar senha</DropdownMenuItem>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={logout}><LogOut /> Sair desta sessão</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>

          <main className="min-w-0 flex-1 p-5 lg:p-8">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
