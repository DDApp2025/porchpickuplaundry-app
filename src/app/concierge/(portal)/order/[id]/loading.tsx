import { getT } from "@/i18n/server";

export default async function Loading() {
  const t = await getT("runner");
  return (
    <div className="max-w-2xl space-y-4" aria-busy="true" aria-label={t("loading")}>
      <div className="skeleton h-9 w-56" />
      <div className="skeleton h-24 w-full" />
      <div className="skeleton h-44 w-full" />
      <div className="skeleton h-28 w-full" />
    </div>
  );
}
