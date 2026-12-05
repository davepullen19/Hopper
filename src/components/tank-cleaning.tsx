"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { completeTankCleaning } from "@/app/actions/tanks";

export function TankCleaning({ code, cycle, causticDone, paaDone }: {
  code: string;
  cycle: string;
  causticDone: boolean;
  paaDone: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function complete(step: "caustic" | "paa") {
    startTransition(async () => {
      const result = await completeTankCleaning(code, cycle, step);
      if (!result.ok) toast.error(result.error);
      router.refresh();
    });
  }

  if (paaDone) return <span className="text-muted-foreground">CIP complete</span>;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {causticDone ? <span className="text-muted-foreground">Caustic done</span> :
        <Button size="sm" variant="outline" disabled={pending} onClick={() => complete("caustic")}>Mark caustic done</Button>}
      <Button size="sm" variant="outline" disabled={pending || !causticDone} onClick={() => complete("paa")}>Mark PAA done</Button>
    </div>
  );
}
