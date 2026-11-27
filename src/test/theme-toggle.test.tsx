import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ThemeToggle } from "@/components/deepsentry/ThemeToggle";

afterEach(() => {
  cleanup();
  localStorage.removeItem("deepsentry-theme");
  document.documentElement.classList.remove("dark");
  document.documentElement.style.colorScheme = "";
});

describe("Theme toggle", () => {
  it("shows both choices, switches directly and persists the selected theme", () => {
    localStorage.setItem("deepsentry-theme", "dark");
    document.documentElement.classList.add("dark");
    render(<ThemeToggle />);
    const light = screen.getByRole("button", { name: "Light mode" });
    const dark = screen.getByRole("button", { name: "Dark mode" });
    expect(dark).toHaveAttribute("aria-pressed", "true");
    expect(light).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(light);
    expect(light).toHaveAttribute("aria-pressed", "true");
    expect(dark).toHaveAttribute("aria-pressed", "false");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(localStorage.getItem("deepsentry-theme")).toBe("light");
    fireEvent.click(dark);
    expect(dark).toHaveAttribute("aria-pressed", "true");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("deepsentry-theme")).toBe("dark");
  });

  it("restores a previously selected light theme", () => {
    localStorage.setItem("deepsentry-theme", "light");
    render(<ThemeToggle />);
    expect(screen.getByRole("button", { name: "Light mode" })).toHaveAttribute("aria-pressed", "true");
  });
});
