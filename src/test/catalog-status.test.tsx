import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CatalogErrorState, CatalogLoading } from "@/components/crm/catalog-status";

describe("CatalogErrorState", () => {
  it("shows the failure title and message and calls onRetry when Retry is clicked", () => {
    const onRetry = vi.fn();
    render(
      <CatalogErrorState
        title="Destinations couldn't be loaded"
        message="Authentication token has expired."
        onRetry={onRetry}
      />,
    );

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Destinations couldn't be loaded");
    expect(alert).toHaveTextContent("Authentication token has expired.");

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("CatalogLoading", () => {
  it("announces which catalog is loading", () => {
    render(<CatalogLoading label="packages" />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading packages…");
  });
});
