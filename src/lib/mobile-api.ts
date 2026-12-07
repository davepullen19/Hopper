import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import { prisma } from "@/lib/db";
import type { UserRole } from "@prisma/client";

const audience = "hopper-mobile";
export const mobileTokenLifetime = 60 * 60 * 8;

function signingKey() {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set");
  return new TextEncoder().encode(`${audience}:${secret}`);
}

export function createMobileToken(userId: string) {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(audience)
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${mobileTokenLifetime}s`)
    .sign(signingKey());
}

export function mobileJson(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export function mobileError(status: number, code: string, message: string) {
  return mobileJson({ error: { code, message } }, status);
}

async function getMobileUser(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return null;

  const key = signingKey();
  const session = await jwtVerify(token, key, {
    audience,
    algorithms: ["HS256"],
    requiredClaims: ["sub", "exp"],
  }).catch(() => null);
  if (!session?.payload.sub) return null;

  return prisma.user.findUnique({
    where: { id: session.payload.sub },
    select: { id: true, name: true, role: true, companyId: true, company: { select: { legacyTankLabels: true } } },
  });
}

type MobileUser = NonNullable<Awaited<ReturnType<typeof getMobileUser>>>;

export function mobileRoute(handler: (request: Request) => Promise<Response>, access: "public"): (request: Request) => Promise<Response>;
export function mobileRoute(
  handler: (request: Request, user: MobileUser) => Promise<Response>,
  access?: "signed-in" | readonly UserRole[],
): (request: Request) => Promise<Response>;
export function mobileRoute(
  handler: ((request: Request) => Promise<Response>) | ((request: Request, user: MobileUser) => Promise<Response>),
  access: "public" | "signed-in" | readonly UserRole[] = "signed-in",
) {
  return async (request: Request) => {
    try {
      if (access !== "public") {
        const user = await getMobileUser(request);
        if (!user) {
          const response = mobileError(401, "unauthorized", "A valid bearer token is required.");
          response.headers.set("WWW-Authenticate", "Bearer");
          return response;
        }
        if (access !== "signed-in" && !access.includes(user.role)) {
          return mobileError(403, "forbidden", "Your account cannot perform this action.");
        }
        return await handler(request, user);
      }
      return await (handler as (request: Request) => Promise<Response>)(request);
    } catch (error) {
      console.error("Mobile API request failed", error);
      return mobileError(500, "internal_error", "The request could not be completed.");
    }
  };
}

export const mobilePagination = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(2_147_483_647).default(0),
});

export function mobileList<T>(rows: T[], limit: number, offset: number) {
  return mobileJson({
    items: rows.slice(0, limit),
    nextOffset: rows.length > limit ? offset + limit : null,
  });
}
