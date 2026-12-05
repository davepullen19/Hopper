"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireWebUser } from "@/lib/auth";
import { changeContainer } from "@/lib/containers";
import { prisma } from "@/lib/db";
import { tankCode } from "@/lib/tanks";
import { TraceabilityError } from "@/lib/traceability";

export async function registerContainer(_state: string, form: FormData): Promise<string> {
  const { companyId, role } = await requireWebUser();
  if (role === "VIEWER" || role === "SALES") return "You don’t have permission to register containers.";
  const code = tankCode.safeParse(form.get("code"));
  const packageType = z.enum(["CASK", "KEG"]).safeParse(form.get("packageType"));
  if (!code.success || !packageType.success) return "Enter a valid code and choose cask or keg.";
  try {
    await prisma.container.create({ data: { companyId, code: code.data, packageType: packageType.data } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return "That container code is already in use.";
    }
    throw error;
  }
  revalidatePath("/containers");
  return "";
}

const changeSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("FILLED"), lotId: z.string().cuid() }),
  z.object({ type: z.literal("DISPATCHED"), orderId: z.string().cuid() }),
  z.object({ type: z.literal("RETURNED") }),
]);

export async function updateContainer(id: string, lastEventId: string | null, _state: string, form: FormData): Promise<string> {
  const { companyId, role } = await requireWebUser();
  const change = changeSchema.safeParse(Object.fromEntries(form));
  if (!change.success) return "Choose a valid lot or order.";
  if (role === "VIEWER" || (role === "SALES" && change.data.type === "FILLED")) {
    return "You don’t have permission to make this change.";
  }

  try {
    await changeContainer(companyId, id, lastEventId, change.data);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2025") return "Container not found.";
      if (error.code === "P2034") return "Another change was saved at the same time. Refresh and try again.";
      throw error;
    }
    if (error instanceof TraceabilityError) return error.message;
    throw error;
  }

  revalidatePath("/containers");
  revalidatePath(`/containers/${id}`);
  if (change.data.type === "DISPATCHED") revalidatePath(`/orders/${change.data.orderId}`);
  return "";
}
