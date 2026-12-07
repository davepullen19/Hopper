import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { isAdminRole, requireWebUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

const pageSize = 50;
const timestamp = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium", timeStyle: "short", timeZone: "UTC",
});

export default async function UserActivityPage({ searchParams }: {
  searchParams: Promise<{ user?: string; before?: string }>;
}) {
  const viewer = await requireWebUser();
  const { user, before } = await searchParams;
  const isAdmin = isAdminRole(viewer.role);
  if (!isAdmin && user && user !== viewer.id) notFound();

  const actorId = user || (isAdmin ? undefined : viewer.id);
  const where = { companyId: viewer.companyId, actorId };
  const [actor, cursor] = await Promise.all([
    actorId ? prisma.user.findFirst({
      where: { companyId: viewer.companyId, id: actorId },
      select: { name: true },
    }) : null,
    before ? prisma.userActivity.findFirst({
      where: { ...where, id: before },
      select: { id: true, createdAt: true },
    }) : null,
  ]);
  if (before && !cursor) notFound();

  const rows = await prisma.userActivity.findMany({
    where: {
      ...where,
      ...(cursor ? { OR: [
        { createdAt: { lt: cursor.createdAt } },
        { createdAt: cursor.createdAt, id: { lt: cursor.id } },
      ] } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: pageSize + 1,
  });
  const actorName = actor?.name ?? rows[0]?.actorName;
  if (actorId && !actorName && !cursor) notFound();

  const events = rows.slice(0, pageSize);
  return (
    <div className="space-y-4">
      <Link href="/users" className={buttonVariants({ variant: "ghost", size: "sm" })}>
        <ArrowLeft aria-hidden className="size-4" /> Users
      </Link>
      <PageHeader
        title={actorId === viewer.id ? "My activity" : actorName ? `${actorName}’s activity` : "Team activity"}
        description="Recorded actions in this brewery, newest first. Times are shown in UTC."
      />
      {isAdmin && actorId && (
        <Link href="/users/activity" className={buttonVariants({ variant: "outline", size: "sm" })}>
          All team activity
        </Link>
      )}
      {events.length ? (
        <ul className="divide-y rounded-lg border">
          {events.map((event) => (
            <li key={event.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-4 py-3 text-sm">
              <div className="min-w-0 break-words">
                <span className="font-medium">{event.action}</span>
                {event.subject && <span className="text-muted-foreground"> · {event.subject}</span>}
                {!actorId && (
                  <Link className="block text-muted-foreground hover:underline" href={{ pathname: "/users/activity", query: { user: event.actorId } }}>
                    {event.actorName}
                  </Link>
                )}
              </div>
              <time dateTime={event.createdAt.toISOString()} className="whitespace-nowrap text-muted-foreground">
                {timestamp.format(event.createdAt)}
              </time>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-lg border p-6 text-sm text-muted-foreground">No activity recorded yet.</p>
      )}
      {(before || rows.length > pageSize) && (
        <div className="flex gap-2">
          {before && <Link className={buttonVariants({ variant: "outline", size: "sm" })} href={{ pathname: "/users/activity", query: { user } }}>Latest activity</Link>}
          {rows.length > pageSize && (
            <Link className={buttonVariants({ variant: "outline", size: "sm" })} href={{ pathname: "/users/activity", query: { user, before: events.at(-1)?.id } }}>
              Older activity
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
