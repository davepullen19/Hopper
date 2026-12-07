import { Badge, type BadgeProps } from "@/components/ui/badge";
import { cn, humanize } from "@/lib/utils";

const batchColors: Record<string, { accent: string; surface: string }> = {
  PLANNED: {
    accent: "text-yellow-800 dark:text-yellow-200",
    surface: "border-yellow-200 bg-yellow-50 dark:border-yellow-900 dark:bg-yellow-950",
  },
  BREWED: {
    accent: "text-blue-800 dark:text-blue-200",
    surface: "border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950",
  },
  FERMENTING: {
    accent: "text-orange-800 dark:text-orange-200",
    surface: "border-orange-200 bg-orange-50 dark:border-orange-900 dark:bg-orange-950",
  },
  CONDITIONING: {
    accent: "text-purple-800 dark:text-purple-200",
    surface: "border-purple-200 bg-purple-50 dark:border-purple-900 dark:bg-purple-950",
  },
  READY_TO_PACKAGE: {
    accent: "text-cyan-800 dark:text-cyan-200",
    surface: "border-cyan-200 bg-cyan-50 dark:border-cyan-900 dark:bg-cyan-950",
  },
  COMPLETE: {
    accent: "text-green-800 dark:text-green-200",
    surface: "border-green-200 bg-green-50 dark:border-green-900 dark:bg-green-950",
  },
  DUMPED: {
    accent: "text-red-800 dark:text-red-200",
    surface: "border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950",
  },
};

function batchColorsFor(status: string) {
  return batchColors[status === "PACKAGED" ? "READY_TO_PACKAGE" : status];
}

const orderVariant: Record<string, BadgeProps["variant"]> = {
  DRAFT: "muted",
  CONFIRMED: "info",
  ALLOCATED: "warning",
  FULFILLED: "success",
  CANCELLED: "destructive",
};

const movementVariant: Record<string, BadgeProps["variant"]> = {
  PURCHASE: "success",
  RETURN: "success",
  PRODUCE: "success",
  CONSUME: "warning",
  PACKAGE: "warning",
  ALLOCATE: "warning",
  ADJUSTMENT: "muted",
};

export function batchStatusLabel(status: string) {
  if (status === "BREWED") return "Brewing";
  if (status === "READY_TO_PACKAGE" || status === "PACKAGED") return "Ready to package";
  return humanize(status);
}

export function batchStatusAccent(status: string) {
  return batchColorsFor(status)?.accent ?? "text-muted-foreground";
}

export function BatchStatusBadge({ status }: { status: string }) {
  const colors = batchColorsFor(status);
  return <Badge variant="outline" className={cn(colors?.surface, batchStatusAccent(status))}>{batchStatusLabel(status)}</Badge>;
}

export function OrderStatusBadge({ status }: { status: string }) {
  return <Badge variant={orderVariant[status] ?? "secondary"}>{humanize(status)}</Badge>;
}

export function MovementTypeBadge({ type }: { type: string }) {
  return <Badge variant={movementVariant[type] ?? "secondary"}>{humanize(type)}</Badge>;
}
