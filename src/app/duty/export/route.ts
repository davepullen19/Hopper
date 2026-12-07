import { getCurrentUser, isAdminRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { monthField } from "@/lib/duty-return";

export async function GET(request: Request) {
  const actor = await getCurrentUser();
  if (!actor || !isAdminRole(actor.role)) return new Response(null, { status: 404 });
  const month = monthField.safeParse(new URL(request.url).searchParams.get("month"));
  if (!month.success) return new Response(null, { status: 400 });
  const saved = await prisma.dutyReturn.findUnique({
    where: { companyId_month: { companyId: actor.companyId, month: month.data } },
  });
  if (!saved) return new Response(null, { status: 404 });
  const { companyId: _companyId, ...report } = saved;
  return Response.json(report, { headers: {
    "Content-Disposition": `attachment; filename="hopper-duty-${month.data}.json"`,
    "Cache-Control": "private, no-store",
  } });
}
