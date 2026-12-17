import { getT } from "@/i18n/server";

export default async function Loading() {
  const t = await getT("runner");
  return (
    <div className="max-w-2xl" aria-busy="true" aria-label={t("loading")}>
      <div className="skeleton h-9 w-40 mb-3" />
      <div className="skeleton h-5 w-full mb-5" />
      <div className="grid gap-3 sm:grid-cols-3 mb-6">
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton h-28" />
        ))}
      </div>
      <div className="skeleton h-16 w-full mb-2" />
      <div className="skeleton h-16 w-full" />
    </div>
  );
}
