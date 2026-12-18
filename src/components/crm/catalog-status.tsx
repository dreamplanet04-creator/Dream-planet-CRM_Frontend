import { RotateCw, TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * Shown in place of a catalog list when the Dream Planet API request failed.
 * The CRM never substitutes demo data while the API is configured; this state
 * explains the failure and offers a retry.
 */
export function CatalogErrorState({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry: () => void;
}) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <TriangleAlert className="size-5" />
      </div>
      <h3 className="mt-4 text-sm font-semibold text-foreground">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">{message}</p>
      <Button type="button" variant="outline" size="sm" className="mt-4" onClick={onRetry}>
        <RotateCw className="size-4" />
        Retry
      </Button>
    </div>
  );
}

/** Placeholder shown inside a list card while the first API read is in flight. */
export function CatalogLoading({ label }: { label: string }) {
  return (
    <p role="status" className="px-6 py-16 text-center text-sm text-muted-foreground">
      Loading {label}…
    </p>
  );
}
