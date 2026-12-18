import { createFileRoute } from "@tanstack/react-router";
import { PackagesManager } from "@/components/crm/crud-modules";

function PackageEditorPage() {
  const { id } = Route.useParams();
  return <PackagesManager packageId={id} />;
}

export const Route = createFileRoute("/_crm/packages/$id")({
  head: () => ({ meta: [{ title: "Package editor — Dream Planet CRM" }] }),
  component: PackageEditorPage,
});
