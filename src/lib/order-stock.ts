type StockLine = {
  productId: string;
  quantity: number;
  allocatedQuantity: number;
};

export type OrderProduct = {
  id: string;
  name: string;
  unitSize: string;
  available: number;
};

export function orderStock(lines: StockLine[], availableByProduct: ReadonlyMap<string, number>) {
  const remainingStock = new Map(availableByProduct);
  const coverage = lines.map((line) => {
    const allocated = Math.min(line.quantity, line.allocatedQuantity);
    const unallocated = line.quantity - allocated;
    const available = Math.max(0, Math.floor(remainingStock.get(line.productId) ?? 0));
    const readyToAllocate = Math.min(unallocated, available);
    remainingStock.set(line.productId, available - readyToAllocate);
    return {
      ordered: line.quantity,
      allocated,
      readyToAllocate,
      awaitingStock: unallocated - readyToAllocate,
    };
  });

  return {
    lines: coverage,
    totals: coverage.reduce(
      (total, line) => ({
        ordered: total.ordered + line.ordered,
        allocated: total.allocated + line.allocated,
        readyToAllocate: total.readyToAllocate + line.readyToAllocate,
        awaitingStock: total.awaitingStock + line.awaitingStock,
      }),
      { ordered: 0, allocated: 0, readyToAllocate: 0, awaitingStock: 0 },
    ),
  };
}
