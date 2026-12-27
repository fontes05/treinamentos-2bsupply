export const ADMIN_MODULES = [
  { key: "dashboard", label: "Dashboard", path: "/admin" },
  { key: "trainings", label: "Treinamentos", path: "/admin/treinamentos" },
  { key: "categories", label: "Categorias", path: "/admin/categorias" },
  { key: "banners", label: "Banners", path: "/admin/banners" },
  { key: "testimonials", label: "Depoimentos", path: "/admin/depoimentos" },
  { key: "enrollments", label: "Inscrições", path: "/admin/inscricoes" },
  { key: "reports", label: "Relatórios", path: "/admin/relatorios" },
  { key: "profitability", label: "Custos e Rentabilidade", path: "/admin/rentabilidade" },
  { key: "content", label: "Conteúdos", path: "/admin/conteudos" },
  { key: "redirects", label: "Redirecionamentos", path: "/admin/redirecionamentos" },
  { key: "settings", label: "Configurações", path: "/admin/configuracoes" },
  { key: "seo", label: "SEO", path: "/admin/seo" },
  { key: "users", label: "Usuários", path: "/admin/usuarios" },
] as const;

export type AdminModule = (typeof ADMIN_MODULES)[number]["key"];
export type PermissionAction = "view" | "create" | "edit" | "delete";
export type AccessRole =
  | "super_admin"
  | "admin"
  | "editor"
  | "viewer"
  | "custom";

export type ModulePermission = Record<PermissionAction, boolean>;
export type PermissionMap = Record<AdminModule, ModulePermission>;

export const ROLE_LABELS: Record<AccessRole, string> = {
  super_admin: "Super Administrador",
  admin: "Administrador",
  editor: "Editor",
  viewer: "Visualizador",
  custom: "Personalizado",
};

const emptyModulePermission = (): ModulePermission => ({
  view: false,
  create: false,
  edit: false,
  delete: false,
});

export function emptyPermissions(): PermissionMap {
  return Object.fromEntries(
    ADMIN_MODULES.map(({ key }) => [key, emptyModulePermission()]),
  ) as PermissionMap;
}

export function permissionsForRole(role: AccessRole): PermissionMap {
  const permissions = emptyPermissions();

  if (role === "super_admin") {
    for (const moduleDefinition of ADMIN_MODULES) {
      permissions[moduleDefinition.key] = { view: true, create: true, edit: true, delete: true };
    }
    return permissions;
  }

  if (role === "admin") {
    for (const moduleDefinition of ADMIN_MODULES) {
      if (moduleDefinition.key !== "users") {
        permissions[moduleDefinition.key] = { view: true, create: true, edit: true, delete: true };
      }
    }
    return permissions;
  }

  const contentModules: AdminModule[] = [
    "dashboard",
    "trainings",
    "categories",
    "banners",
    "testimonials",
    "enrollments",
    "content",
    "redirects",
    "seo",
  ];

  if (role === "editor") {
    for (const moduleKey of contentModules) {
      permissions[moduleKey] = { view: true, create: true, edit: true, delete: false };
    }
  } else if (role === "viewer") {
    for (const moduleKey of contentModules) {
      permissions[moduleKey].view = true;
    }
  }

  return permissions;
}

export function normalizePermissions(value: unknown): PermissionMap {
  const normalized = emptyPermissions();
  if (!value || typeof value !== "object") return normalized;

  for (const { key } of ADMIN_MODULES) {
    const candidate = (value as Record<string, unknown>)[key];
    if (!candidate || typeof candidate !== "object") continue;
    const raw = candidate as Record<string, unknown>;
    normalized[key] = {
      view: raw.view === true,
      create: raw.view === true && raw.create === true,
      edit: raw.view === true && raw.edit === true,
      delete: raw.view === true && raw.delete === true,
    };
  }
  return normalized;
}

export function hasPermission(
  permissions: PermissionMap | null | undefined,
  moduleKey: AdminModule,
  action: PermissionAction = "view",
) {
  return permissions?.[moduleKey]?.[action] === true;
}

export function moduleForAdminPath(pathname: string): AdminModule | null {
  if (pathname === "/admin" || pathname === "/admin/") return "dashboard";
  if (pathname === "/admin/clientes" || pathname.startsWith("/admin/clientes/")) return "enrollments";
  const ordered = [...ADMIN_MODULES]
    .filter(({ path }) => path !== "/admin")
    .sort((a, b) => b.path.length - a.path.length);
  return ordered.find(({ path }) => pathname === path || pathname.startsWith(`${path}/`))?.key ?? null;
}

export function permissionsWithinGrant(
  requested: PermissionMap,
  actor: PermissionMap,
) {
  return ADMIN_MODULES.every(({ key }) =>
    (["view", "create", "edit", "delete"] as PermissionAction[]).every(
      (action) => !requested[key][action] || actor[key][action],
    ),
  );
}
