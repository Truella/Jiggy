// IDs are permanent positions in the full catalog, even after retirement.
export function library(photos, day) {
  const archive = Array.from(
    { length: photos.length + 12 },
    (_, i) => i,
  ).reverse();
  const active = archive.slice(0, 100);
  const latest = photos.at(-1)?.date;
  const batch = active
    .filter((i) => latest && photos[i - 12]?.date === latest)
    .reverse();
  const fresh = latest === day ? batch : [];
  const categories = {
    All: [...batch, ...active.filter((i) => !batch.includes(i))],
  };
  if (fresh.length) categories["New Today"] = fresh;
  for (const i of categories.All) {
    for (const tag of photos[i - 12]?.tags ?? ["Illustrations"]) {
      (categories[tag] ??= []).push(i);
    }
  }
  return { archive, categories, fresh, featured: batch[0] ?? active[0] };
}
