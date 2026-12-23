import { requireActiveAdmin } from "@/lib/admin/server-auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const authorization = await requireActiveAdmin();
  if (!authorization.ok) return authorization.response;
  return Response.json({ profile: authorization.profile });
}
