import { PillNavigation } from "@/components/pill-navigation";

const tabs = [
  { href: "/batches", label: "Active batches" },
  { href: "/batches/history", label: "History" },
] as const;

export function BatchesNavigation({ active }: { active: "active" | "history" }) {
  return (
    <div className="mb-4">
      <PillNavigation label="Batch lists" items={tabs} activeHref={active === "active" ? "/batches" : "/batches/history"} />
    </div>
  );
}
