import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

export const ADMIN_AUTH_FLOW_COOKIE = "treinamentos-admin-auth-flow";
export const ADMIN_AUTH_FLOW_MAX_AGE = 15 * 60;

export type AdminAuthFlow = "invite" | "recovery";

type FlowPayload = {
  userId: string;
  sessionId: string;
  flow: AdminAuthFlow;
  expiresAt: number;
};

function signingSecret() {
  const secret = process.env.ADMIN_AUTH_FLOW_SECRET ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("ADMIN_AUTH_FLOW_SECRET não configurado.");
  return secret;
}

function signature(value: string) {
  return createHmac("sha256", signingSecret()).update(value).digest("base64url");
}

export function createAdminAuthFlowToken(userId: string, sessionId: string, flow: AdminAuthFlow) {
  const payload: FlowPayload = {
    userId,
    sessionId,
    flow,
    expiresAt: Date.now() + ADMIN_AUTH_FLOW_MAX_AGE * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${signature(encoded)}`;
}

export function verifyAdminAuthFlowToken(token: string | undefined | null): FlowPayload | null {
  if (!token) return null;
  const [encoded, receivedSignature, extra] = token.split(".");
  if (!encoded || !receivedSignature || extra) return null;

  const expectedSignature = signature(encoded);
  const expected = Buffer.from(expectedSignature);
  const received = Buffer.from(receivedSignature);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;

  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as FlowPayload;
    if (
      !payload.userId ||
      !payload.sessionId ||
      !["invite", "recovery"].includes(payload.flow) ||
      !Number.isFinite(payload.expiresAt) ||
      payload.expiresAt <= Date.now()
    ) return null;
    return payload;
  } catch {
    return null;
  }
}

export const adminAuthFlowCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: ADMIN_AUTH_FLOW_MAX_AGE,
};
