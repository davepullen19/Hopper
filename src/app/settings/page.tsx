import Link from "next/link";
import { prisma } from "@/lib/db";
import { PageHeader } from "@/components/page-header";
import { requireWebUser, isAdminRole } from "@/lib/auth";
import { getCodeSettings, previewCode } from "@/lib/brewery-codes";
import { CodePrefixForm } from "./code-prefix-form";
import { SettingsClient } from "./settings-client";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const currentUser = await requireWebUser();
  const isAdmin = isAdminRole(currentUser.role);
  const { companyId } = currentUser;
  const [company, settings] = await Promise.all([
    prisma.company.findUniqueOrThrow({ where: { id: companyId } }),
    isAdmin ? getCodeSettings(companyId) : null,
  ]);
  const [nextBatch, nextTank] = await Promise.all([
    settings?.batchPrefix ? previewCode(companyId, "batch", settings.batchPrefix) : null,
    settings?.tankPrefix ? previewCode(companyId, "tank", settings.tankPrefix) : null,
  ]);

  return (
    <div>
      <PageHeader
        title="Settings"
        description="Manage your brewery profile, code prefixes, and password."
        action={<Link href="/settings/brewery" className="text-sm underline">Brewery setup</Link>}
      />
      <SettingsClient
        company={company}
        isAdmin={isAdmin}
      >
        {isAdmin && (
          <CodePrefixForm
            batchPrefix={settings?.batchPrefix ?? ""}
            tankPrefix={settings?.tankPrefix ?? ""}
            nextBatch={nextBatch}
            nextTank={nextTank}
          />
        )}
      </SettingsClient>
    </div>
  );
}
