"use client";

import { useSelectedLayoutSegment } from "next/navigation";
import { PillNavigation } from "@/components/pill-navigation";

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
    <PillNavigation
      label="Batch sections"
      prefetch
      activeHref={segment ? `${base}/${segment}` : base}
      items={sections.map(({ segment, label }) => ({ href: segment ? `${base}/${segment}` : base, label }))}
    />
  );
}
