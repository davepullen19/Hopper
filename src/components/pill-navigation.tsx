import Link from "next/link";
import { cn } from "@/lib/utils";

export function PillNavigation({ label, items, activeHref, prefetch }: {
  label: string;
  items: readonly { href: string; label: string }[];
  activeHref: string;
  prefetch?: boolean;
}) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-2 border-b pb-3">
      {items.map(({ href, label }) => {
        const active = href === activeHref;
        return (
          <Link
            key={href}
            href={href}
            prefetch={active ? false : prefetch}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active ? "bg-accent text-foreground" : "bg-card text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
