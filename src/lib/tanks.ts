import { z } from "zod";

export const tankCode = z.string().trim().toUpperCase().regex(
  /^[A-Z0-9][A-Z0-9-]{0,39}$/,
  "Use up to 40 letters, digits, and hyphens for the tank code.",
);

export const tankDetails = z.object({
  name: z.string().trim().min(1, "Enter a tank name.").max(100),
  capacityL: z.coerce.number().finite().positive("Enter a capacity greater than zero."),
  inService: z.boolean(),
});

export function tankNeedsCleaning(tank: {
  cleaningDueAt: Date | null;
  causticCompletedAt: Date | null;
  paaCompletedAt: Date | null;
}) {
  return Boolean(tank.cleaningDueAt && (!tank.causticCompletedAt || !tank.paaCompletedAt));
}
