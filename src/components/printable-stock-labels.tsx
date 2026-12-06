"use client";

import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const maxCopies = 1000;

export function PrintableStockLabels({ quantity, children }: { quantity: number; children: ReactNode }) {
  const [copies, setCopies] = useState(String(Math.min(maxCopies, Math.max(1, Math.floor(quantity)))));
  const labels = useRef<HTMLDivElement>(null);
  const count = Number(copies);
  const valid = Number.isInteger(count) && count >= 1 && count <= maxCopies;

  return (
    <>
      <form className="flex flex-wrap items-end gap-2 print:hidden" onSubmit={async (event) => {
        event.preventDefault();
        if (!valid) return;
        try {
          await Promise.all(Array.from(labels.current?.querySelectorAll("img") ?? [], (image) => image.decode()));
          window.print();
        } catch {
          toast.error("The label could not load. Refresh the page and try again.");
        }
      }}>
        <label className="text-sm">Label quantity
          <Input className="mt-1 w-28" type="number" min={1} max={maxCopies} step={1} required value={copies} onChange={(event) => setCopies(event.target.value)} />
        </label>
        <Button disabled={!valid}>Print labels</Button>
      </form>
      <div ref={labels} className="print:flex print:flex-wrap">
        {children}
        {valid && Array.from({ length: count - 1 }, (_, index) => (
          <div key={index} className="hidden print:block print:break-inside-avoid">{children}</div>
        ))}
      </div>
    </>
  );
}
