import { createFileRoute } from "@tanstack/react-router";
import { PackagesManager } from "@/components/crm/crud-modules";
import { crmHead, mergeSearch } from "@/lib/crm/head";
import { listSearchSchema, type ListSearch } from "@/lib/crm/list-search";

export const Route = createFileRoute("/_crm/packages")({
  validateSearch: listSearchSchema,
  head: () => crmHead("Packages", "Manage tour packages and their website relationship data."),
  component: PackagesPage,
});

// Search text, status filters and the open package live in the URL so dashboard
// cards and global search can deep link straight into a filtered view.
function PackagesPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const setSearch = (patch: ListSearch) =>
    void navigate({ to: ".", search: (prev) => mergeSearch(prev, patch), replace: true });
  return <PackagesManager search={search} setSearch={setSearch} />;
}
