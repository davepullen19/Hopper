import { PageHeader } from "@/components/page-header";
import { isAdminRole, requireWebUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { UsersClient } from "./users-client";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const { id, role, companyId } = await requireWebUser();
  const isAdmin = isAdminRole(role);
  const records = await prisma.user.findMany({
    where: { companyId },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, email: true, role: true, passwordHash: true },
  });

  return (
    <div>
      <PageHeader
        title="Users"
        description={isAdmin ? "Manage brewery users and sign-in access." : "User profiles for your brewery."}
      />
      <UsersClient
        users={records.map(({ passwordHash, ...user }) => ({
          ...user,
          hasPassword: Boolean(passwordHash),
        }))}
        currentUserId={id}
        isAdmin={isAdmin}
        isOwner={role === "OWNER"}
      />
    </div>
  );
}
