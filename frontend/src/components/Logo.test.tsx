import { render, screen } from "@testing-library/react";
import { Logo } from "./Logo";

describe("Logo", () => {
  it("renders the primary mark SVG with exact colors", () => {
    const { container } = render(<Logo variant="mark" size={32} />);
    const svg = screen.getByRole("img", { name: "FitCheck AI" });
    expect(svg).toHaveAttribute("width", "32");
    expect(svg).toHaveAttribute("height", "32");
    const rect = container.querySelector("rect");
    expect(rect).toHaveAttribute("fill", "#0F6B5C");
    expect(rect).toHaveAttribute("rx", "16");
  });

  it("renders reverse mark and lockup with Mist tile and Forest shirt", () => {
    const { container } = render(<Logo variant="lockup" reverse size={40} />);
    expect(screen.getByText("FitCheck")).toBeInTheDocument();
    expect(screen.getByText("AI")).toBeInTheDocument();
    const rect = container.querySelector("rect");
    expect(rect).toHaveAttribute("fill", "#DDEEE9");
    const paths = container.querySelectorAll("path");
    expect(paths[0]).toHaveAttribute("fill", "#0F6B5C");
    expect(paths[1]).toHaveAttribute("stroke", "#DDEEE9");
  });

  it("clamps minimum mark size to 16 px and adds >= quarter-width clear space", () => {
    const { container } = render(<Logo variant="mark" size={8} />);
    const svg = screen.getByRole("img", { name: "FitCheck AI" });
    expect(svg).toHaveAttribute("width", "16");
    expect(svg).toHaveAttribute("height", "16");
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.style.padding).toBe("4px");
  });
});
