import type { Metadata } from "next";

import { UserManagement } from "@/components/admin/UserManagement";

export const metadata: Metadata = {
  title: "Usuários | Administração 2BSUPPLY",
  robots: { index: false, follow: false },
};

export default function UsersPage() {
  return <UserManagement />;
}
