"use client";

import { useState } from "react";
import Link from "next/link";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { type ColumnDef } from "@tanstack/react-table";
import { Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import { DataTable } from "@/components/data-table";
import { Field } from "@/components/form-field";
import { ConfirmButton } from "@/components/confirm-button";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { OrderStatusBadge } from "@/components/status-badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { orderSchema, type OrderInput } from "@/lib/validations";
import { formatDate, formatNumber } from "@/lib/utils";
import { orderStock, type OrderProduct } from "@/lib/order-stock";
import { createOrder, updateOrder, deleteOrder } from "@/app/actions/orders";

type Option = { id: string; name: string };

type OrderRow = {
  id: string;
  orderNumber: string;
  status: string;
  requestedDeliveryDate: Date | null;
  customer: { name: string };
  lineItems: {
    productId: string;
    quantity: number;
    allocatedQuantity: number;
    product: { inventoryItem: { currentQuantity: number } | null };
  }[];
};

export type OrderDefaults = {
  id: string;
  customerId: string;
  requestedDeliveryDate: Date | null;
  notes: string | null;
  lineItems: { productId: string; quantity: number }[];
};

function toDateInput(d: Date | null | undefined) {
  return d ? new Date(d).toISOString().slice(0, 10) : "";
}

export function OrderDialog({
  order,
  initialCustomerId,
  customers,
  products,
  open,
  onOpenChange,
}: {
  order?: OrderDefaults;
  initialCustomerId?: string;
  customers: Option[];
  products: OrderProduct[];
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const router = useRouter();
  const {
    register,
    handleSubmit,
    control,
    setValue,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<OrderInput>({
    resolver: zodResolver(orderSchema),
    defaultValues: {
      customerId: order?.customerId ?? initialCustomerId ?? "",
      requestedDeliveryDate: toDateInput(order?.requestedDeliveryDate),
      notes: order?.notes ?? "",
      lineItems: order?.lineItems ?? [{ productId: "", quantity: 1 }],
    },
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: "lineItems",
  });
  const stock = orderStock(
    watch("lineItems").map((line) => ({
      productId: line.productId,
      quantity: line.productId && Number(line.quantity) > 0 ? Number(line.quantity) : 0,
      allocatedQuantity: 0,
    })),
    new Map(products.map((product) => [product.id, product.available])),
  ).totals;

  async function onSubmit(values: OrderInput) {
    const res = order
      ? await updateOrder(order.id, values)
      : await createOrder(values);
    if (res.ok) {
      toast.success(order ? "Order updated" : "Order created");
      reset();
      onOpenChange(false);
      router.refresh();
    } else {
      toast.error(res.error ?? "Failed");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{order ? "Edit order" : "New order"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Customer" required error={errors.customerId?.message}>
              <Select
                value={watch("customerId")}
                onValueChange={(v) => setValue("customerId", v)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select customer" />
                </SelectTrigger>
                <SelectContent>
                  {customers.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Requested delivery date">
              <Input type="date" {...register("requestedDeliveryDate")} />
            </Field>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Line items</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => append({ productId: "", quantity: 1 })}
              >
                <Plus className="h-4 w-4" /> Add
              </Button>
            </div>
            <div className="space-y-2">
              {fields.map((f, idx) => (
                <div key={f.id} className="flex items-end gap-2">
                  <div className="flex-1">
                    <Select
                      value={watch(`lineItems.${idx}.productId`)}
                      onValueChange={(v) =>
                        setValue(`lineItems.${idx}.productId`, v)
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select product" />
                      </SelectTrigger>
                      <SelectContent>
                        {products.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name} ({p.unitSize})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="w-28">
                    <Input
                      type="number"
                      placeholder="Qty"
                      {...register(`lineItems.${idx}.quantity`)}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => remove(idx)}
                    disabled={fields.length === 1}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
            {errors.lineItems && (
              <p className="text-xs font-medium text-destructive">
                {errors.lineItems.message ??
                  "Each line needs a product and a quantity > 0."}
              </p>
            )}
          </div>

          {stock.awaitingStock > 0 && (
            <p role="status" className="rounded-md border border-yellow-300 bg-yellow-50 dark:border-yellow-900 dark:bg-yellow-950 p-3 text-sm">
              <strong>{formatNumber(stock.awaitingStock)} units awaiting stock.</strong>{" "}
              You can save this order and allocate stock as it becomes available.
            </p>
          )}

          <Field label="Notes" error={errors.notes?.message}>
            <Textarea {...register("notes")} rows={2} />
          </Field>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function OrdersClient({
  orders,
  newForCustomerId,
  customers,
  products,
}: {
  orders: OrderRow[];
  newForCustomerId?: string;
  customers: Option[];
  products: OrderProduct[];
}) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = useState(!!newForCustomerId);

  const columns: ColumnDef<OrderRow>[] = [
    {
      accessorKey: "orderNumber",
      header: "Order",
      cell: ({ row }) => (
        <Link
          href={`/orders/${row.original.id}`}
          className="font-medium hover:underline"
        >
          {row.original.orderNumber}
        </Link>
      ),
    },
    {
      id: "customer",
      header: "Customer",
      cell: ({ row }) => row.original.customer.name,
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => <OrderStatusBadge status={row.original.status} />,
    },
    {
      id: "lines",
      header: "Stock readiness",
      cell: ({ row }) => {
        const { status, lineItems } = row.original;
        if (status === "CANCELLED" || status === "FULFILLED") return <span aria-label="Not applicable">—</span>;
        const stock = orderStock(
          lineItems,
          new Map(lineItems.map((line) => [line.productId, line.product.inventoryItem?.currentQuantity ?? 0])),
        ).totals;
        const label = stock.awaitingStock > 0
          ? `${formatNumber(stock.awaitingStock)} awaiting stock`
          : stock.readyToAllocate > 0
            ? `${formatNumber(stock.readyToAllocate)} ready to allocate`
            : "Ready to dispatch";
        return (
          <div className="flex flex-col items-start gap-1">
            <Badge variant={stock.awaitingStock > 0 ? "warning" : stock.readyToAllocate > 0 ? "info" : "success"}>
              {label}
            </Badge>
            <span className="text-xs text-muted-foreground">
              {stock.allocated > 0 && stock.allocated < stock.ordered ? "Partially allocated · " : ""}
              {formatNumber(stock.allocated)}/{formatNumber(stock.ordered)} allocated
            </span>
          </div>
        );
      },
    },
    {
      id: "delivery",
      header: "Delivery",
      cell: ({ row }) => formatDate(row.original.requestedDeliveryDate),
    },
    {
      id: "actions",
      header: "",
      cell: ({ row }) => {
        return (
          <div className="flex justify-end gap-1">
            <ConfirmButton
              title="Delete order?"
              description={`Delete ${row.original.orderNumber}. Allocated orders must be cancelled first.`}
              confirmLabel="Delete"
              successMessage="Order deleted"
              action={() => deleteOrder(row.original.id)}
              trigger={
                <Button variant="ghost" size="icon">
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              }
            />
          </div>
        );
      },
    },
  ];

  return (
    <>
      <DataTable
        columns={columns}
        data={orders}
        searchPlaceholder="Search orders…"
        toolbar={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> New order
          </Button>
        }
      />
      <OrderDialog
        customers={customers}
        initialCustomerId={newForCustomerId}
        products={products}
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open && newForCustomerId) router.replace("/orders", { scroll: false });
        }}
      />
    </>
  );
}
