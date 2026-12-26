import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// No Firebase config in the test environment, so the CRM runs in demo mode and
// the Reports page keeps its local demonstration report without any API calls.

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe("ReportsPage (demo mode)", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.resetModules();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps the local demonstration report and never calls the API", async () => {
    const { ReportsPage } = await import("@/components/crm/reports");
    render(<ReportsPage />);

    expect(
      screen.getByText("Selected range: This Month · demonstration reporting data"),
    ).toBeInTheDocument();

    // Pin the custom range to the demo seed month so the local figures are fixed.
    fireEvent.click(screen.getByRole("button", { name: "Custom" }));
    fireEvent.change(screen.getByLabelText("Start date"), { target: { value: "2026-12-01" } });
    fireEvent.change(screen.getByLabelText("End date"), { target: { value: "2026-12-31" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    expect(
      screen.getByText("Selected range: Custom · demonstration reporting data"),
    ).toBeInTheDocument();
    const metric = (label: string) =>
      screen.getByText(label, { selector: "p" }).nextElementSibling?.textContent;
    expect(metric("Total sales")).toBe("₹2,85,000");
    expect(metric("Payments received")).toBe("₹1,00,000");
    expect(metric("Confirmed clients")).toBe("1");
    expect(screen.getByText("Sales and collection trend")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
