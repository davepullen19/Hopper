"use client";

import { useState } from "react";
import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Menu, X, LogOut, LoaderCircle } from "lucide-react";

import { cn, humanize } from "@/lib/utils";
import { navGroups } from "@/lib/nav";
import { Button } from "@/components/ui/button";
import { signOut } from "@/app/actions/auth";
import type { CurrentUser } from "@/lib/auth";

function NavLinkStatus() {
  const { pending } = useLinkStatus();
  return (
    <span role="status" className="ml-auto">
      {pending && (
        <>
          <LoaderCircle aria-hidden="true" className="h-4 w-4 motion-safe:animate-spin" />
          <span className="sr-only">Loading page</span>
        </>
      )}
    </span>
  );
}

const eagerRoutes = new Set(["/", "/batches", "/inventory", "/orders"]);

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  return (
    <nav aria-label="Main navigation" className="space-y-5 px-3">
      {navGroups.map(({ label, items }) => (
        <div key={label} role="group" aria-label={label} className="space-y-1">
          <p aria-hidden="true" className="px-2.5 pb-0.5 text-xs font-medium text-muted-foreground">
            {label}
          </p>
          {items.map(({ href, icon: Icon, label }) => {
            const active = pathname === href || (href !== "/" && pathname.startsWith(href + "/"));

            function prefetchDestination() {
              if (pathname !== href && !eagerRoutes.has(href)) {
                router.prefetch(href);
              }
            }

            return (
              <Link
                key={href}
                href={href}
                prefetch={pathname !== href && eagerRoutes.has(href)}
                onMouseEnter={prefetchDestination}
                onFocus={prefetchDestination}
                onNavigate={onNavigate}
                aria-current={pathname === href ? "page" : undefined}
                className={cn(
                  "flex min-h-9 items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "bg-accent font-semibold text-accent-foreground"
                    : "font-medium text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
                {label}
                <NavLinkStatus />
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

function Brand({ breweryName }: { breweryName: string }) {
  return (
    <div className="min-w-0 break-words px-5 py-5 font-semibold leading-tight">
      {breweryName}
    </div>
  );
}

function UserMenu({ user }: { user: CurrentUser }) {
  if (!user) return null;
  return (
    <div className="border-t px-4 py-3">
      <div className="mb-2 px-2">
        <div className="truncate text-sm font-medium">{user.name}</div>
        <div className="truncate text-xs text-muted-foreground">
          {user.email}
        </div>
        <div className="mt-0.5 text-xs text-muted-foreground">
          {humanize(user.role)}
          {user.company ? ` · ${user.company.name}` : ""}
        </div>
      </div>
      <form action={signOut}>
        <Button
          type="submit"
          variant="outline"
          size="sm"
          className="w-full justify-start"
        >
          <LogOut className="h-4 w-4" /> Sign out
        </Button>
      </form>
    </div>
  );
}

export function AppShell({
  children,
  user,
}: {
  children: React.ReactNode;
  user: CurrentUser;
}) {
  const pathname = usePathname();
  const breweryName = user?.company?.name.trim() || "Hopper";
  const [mobileOpen, setMobileOpen] = useState(false);

  // Auth pages render without the app chrome.
  if (pathname === "/sign-in" || pathname === "/sign-up") {
    return <>{children}</>;
  }

  return (
    <div className="flex min-h-screen">
      {/* Desktop sidebar */}
      <aside className="hidden w-56 shrink-0 border-r bg-background md:block">
        <div className="sticky top-0 flex h-screen flex-col">
          <Brand breweryName={breweryName} />
          <div className="flex-1 overflow-y-auto pb-6">
            <NavLinks />
          </div>
          <UserMenu user={user} />
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="absolute inset-0 bg-black/60"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute left-0 top-0 flex h-full w-64 flex-col border-r bg-background">
            <div className="flex items-center justify-between">
              <Brand breweryName={breweryName} />
              <Button
                variant="ghost"
                size="icon"
                className="mr-2"
                onClick={() => setMobileOpen(false)}
              >
                <X className="h-5 w-5" />
              </Button>
            </div>
            <div className="flex-1 overflow-y-auto pb-5">
              <NavLinks onNavigate={() => setMobileOpen(false)} />
            </div>
            <UserMenu user={user} />
          </aside>
        </div>
      )}

      {/* Main */}
      <div className="flex min-w-0 flex-1 flex-col bg-card">
        <header className="flex items-center gap-3 border-b bg-card px-4 py-3 md:hidden">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setMobileOpen(true)}
          >
            <Menu className="h-5 w-5" />
          </Button>
          <span className="min-w-0 break-words font-semibold">{breweryName}</span>
        </header>
        <main className="flex-1 overflow-x-hidden p-4 sm:p-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
