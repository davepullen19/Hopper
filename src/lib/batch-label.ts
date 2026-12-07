type BatchLabel = {
  name: string;
  recipe?: { name: string } | null;
};

export function batchSubtitle(batch: BatchLabel) {
  return batch.name.trim() || batch.recipe?.name || null;
}

export function batchLabel(batch: BatchLabel & { code: string }) {
  return [batch.code, batchSubtitle(batch)].filter(Boolean).join(" · ");
}
