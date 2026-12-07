import type { BatchEvent, Prisma } from "@prisma/client";

export const tankTimingEvents = {
  where: {
    OR: [
      { type: "BREWED" },
      { type: "STATUS_CHANGED", metadata: { path: ["to"], equals: "BREWED" } },
      { type: "NOTE_ADDED", metadata: { path: ["action"], equals: "transfer" } },
      { type: "NOTE_ADDED", metadata: { path: ["action"], equals: "tank_assignment" } },
    ],
  },
  orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  select: { type: true, metadata: true, createdAt: true },
} satisfies Prisma.Batch$eventsArgs;

export function hasActiveTank(batch: { vessel: string | null; status: string; emptiedAt?: Date | null }) {
  return Boolean(batch.vessel?.trim() && !batch.emptiedAt
    && ["BREWED", "FERMENTING", "CONDITIONING", "READY_TO_PACKAGE", "PACKAGED"].includes(batch.status));
}

export function getBrewDate(batch: {
  status: string;
  brewDate: Date | null;
  events: Pick<BatchEvent, "type" | "metadata" | "createdAt">[];
}) {
  if (batch.brewDate || batch.status === "PLANNED") return batch.brewDate;
  let startedAt: Date | null = null;
  // Events are newest first. Keep the first start chronologically.
  for (const { type, metadata, createdAt } of batch.events) {
    if (type === "BREWED" || (type === "STATUS_CHANGED" && metadata &&
      typeof metadata === "object" && !Array.isArray(metadata) && metadata.from === "PLANNED" && metadata.to === "BREWED")) {
      startedAt = createdAt;
    }
  }
  return startedAt;
}

export function getTankTiming(batch: {
  vessel: string | null;
  status: string;
  emptiedAt?: Date | null;
  brewDate: Date | null;
  events: Pick<BatchEvent, "type" | "metadata" | "createdAt">[];
}) {
  if (!hasActiveTank(batch)) return null;
  const vessel = batch.vessel?.trim().toUpperCase();
  const arrival = batch.events.find(({ type, metadata }) => {
    if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return false;
    if (type === "STATUS_CHANGED" && metadata.from !== "PLANNED") return false;
    const isBrewStart = type === "BREWED" || type === "STATUS_CHANGED";
    const destination = isBrewStart ? metadata.vessel : metadata.to;
    if (typeof destination === "string") return destination.trim().toUpperCase() === vessel;
    // Older brew starts did not store the vessel. A recorded assignment or
    // transfer into the current vessel takes precedence over that start.
    return isBrewStart && !("vessel" in metadata);
  });
  if (arrival) return { since: arrival.createdAt, estimated: false };
  if (batch.brewDate && batch.brewDate.getTime() <= Date.now()) {
    return { since: batch.brewDate, estimated: true };
  }
  return null;
}

export function formatTankAge(timing: ReturnType<typeof getTankTiming>, now = Date.now()) {
  if (!timing) return null;
  const hours = Math.max(0, Math.floor((now - new Date(timing.since).getTime()) / 3_600_000));
  const days = Math.floor(hours / 24);
  const age = days > 0 ? `${days} ${days === 1 ? "day" : "days"}`
    : timing.estimated ? "less than a day"
    : hours > 0 ? `${hours} ${hours === 1 ? "hour" : "hours"}` : "Less than an hour";
  return timing.estimated ? `Est. ${age}` : age;
}
