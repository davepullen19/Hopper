import { PillNavigation } from "@/components/pill-navigation";

const tabs = {
  active: { href: "/batches", label: "Active batches" },
  planned: { href: "/batches/planned", label: "Planned batches" },
  history: { href: "/batches/history", label: "History" },
};

export function BatchesNavigation({ active }: { active: keyof typeof tabs }) {
  return (
    <div className="mb-4">
      <PillNavigation label="Batch lists" items={Object.values(tabs)} activeHref={tabs[active].href} />
    </div>
  );
}
