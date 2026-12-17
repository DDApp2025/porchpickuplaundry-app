import { getT } from "@/i18n/server";

export default async function Loading() {
  const t = await getT("runner");
  return (
    <div className="max-w-2xl" aria-busy="true" aria-label={t("loading")}>
      <div className="skeleton h-9 w-40 mb-4" />
      <div className="skeleton h-8 w-48 mb-4" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="skeleton h-28 w-full mb-3" />
      ))}
    </div>
  );
}
