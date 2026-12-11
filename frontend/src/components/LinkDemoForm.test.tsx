import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useSearchParams } from "react-router-dom";
import { LinkDemoForm, SAMPLE_PRODUCT_URL, validateProductUrl } from "./LinkDemoForm";

function AppTargetInspector() {
  const [params] = useSearchParams();
  const location = useLocation();
  const state = location.state as { prefillUrl?: string } | null;
  return (
    <div>
      <p data-testid="app-query-url">{params.get("url")}</p>
      <p data-testid="app-state-url">{state?.prefillUrl}</p>
    </div>
  );
}

describe("validateProductUrl", () => {
  it("accepts http and https product links", () => {
    expect(validateProductUrl("https://shop.example.com/item/1")).toEqual({
      ok: true,
      url: "https://shop.example.com/item/1",
    });
  });

  it("rejects empty, malformed, or unsafe protocol links", () => {
    expect(validateProductUrl("").ok).toBe(false);
    expect(validateProductUrl("javascript:alert(1)").ok).toBe(false);
    expect(validateProductUrl("https://localhost/item").ok).toBe(false);
  });
});

describe("LinkDemoForm", () => {
  it("shows validation feedback and hands off valid link to /app", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<LinkDemoForm />} />
          <Route path="/app" element={<AppTargetInspector />} />
        </Routes>
      </MemoryRouter>
    );

    const input = screen.getByPlaceholderText("Paste a link from a shopping site");
    fireEvent.click(screen.getByRole("button", { name: "Find my size" }));
    expect(screen.getByRole("alert")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Fill SAMPLE link" }));
    expect((input as HTMLInputElement).value).toBe(SAMPLE_PRODUCT_URL);

    fireEvent.click(screen.getByRole("button", { name: "Find my size" }));
    expect(screen.getByTestId("app-query-url")).toHaveTextContent(SAMPLE_PRODUCT_URL);
    expect(screen.getByTestId("app-state-url")).toHaveTextContent(SAMPLE_PRODUCT_URL);
  });
});
