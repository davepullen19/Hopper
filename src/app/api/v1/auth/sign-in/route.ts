import { prisma } from "@/lib/db";
import { logUserActivity } from "@/lib/user-activity";
import { authenticateCredentials } from "@/lib/auth";
import { createMobileToken, mobileError, mobileJson, mobileRoute, mobileTokenLifetime } from "@/lib/mobile-api";
import { signInSchema } from "@/lib/validations";

export const POST = mobileRoute(async (request) => {
  const input = signInSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) {
    return mobileError(400, "invalid_input", "Provide a valid email and password.");
  }

  const user = await authenticateCredentials(input.data.email, input.data.password);
  if (!user) {
    return mobileError(401, "invalid_credentials", "Invalid email or password.");
  }

  const { companyId, ...profile } = user;
  const accessToken = await createMobileToken(user.id);
  await logUserActivity(prisma, { ...profile, companyId }, "Signed in on mobile");
  return mobileJson({
    accessToken,
    tokenType: "Bearer",
    expiresIn: mobileTokenLifetime,
    user: profile,
  });
}, "public");
