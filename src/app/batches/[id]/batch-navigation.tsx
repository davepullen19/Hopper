"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { cn } from "@/lib/utils";

const sections = [
  { segment: null, label: "Overview" },
  { segment: "packaging", label: "Packaging" },
  { segment: "ingredients", label: "Ingredients" },
  { segment: "activity", label: "Activity" },
];

export function BatchNavigation({ batchId }: { batchId: string }) {
  const segment = useSelectedLayoutSegment();
  const base = `/batches/${batchId}`;

  return (
    <nav aria-label="Batch sections" className="flex flex-wrap gap-2 border-b pb-3">
      {sections.map((section) => {
        const active = segment === section.segment;
        return (
          <Link
            key={section.label}
            href={section.segment ? `${base}/${section.segment}` : base}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active ? "bg-accent text-foreground" : "bg-card text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            {section.label}
          </Link>
        );
      })}
    </nav>
  );
}
