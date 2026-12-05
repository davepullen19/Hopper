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

  return mobileJson({
    accessToken: await createMobileToken(user.id),
    tokenType: "Bearer",
    expiresIn: mobileTokenLifetime,
    user,
  });
}, "public");
