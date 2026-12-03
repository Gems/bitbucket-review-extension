// The Diff / Rich diff switch (spec R5, D22).
import { describe, expect, it, vi } from "vitest";
import { createModeSwitch } from "../src/ui/switch";

describe("mode switch (R5, D22)", () => {
  it("R5, D22: has Rich diff on the left and Diff on the right", () => {
    const sw = createModeSwitch(document, vi.fn());
    const buttons = Array.from(sw.root.querySelectorAll<HTMLButtonElement>(".brx-switch-button"));
    expect(buttons.map((b) => b.dataset["mode"])).toEqual(["rich", "diff"]);
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual(["Rich diff", "Diff"]);
  });

  it("R5: a click selects the mode of its button, and Diff is pressed at first", () => {
    const onSelect = vi.fn();
    const sw = createModeSwitch(document, onSelect);
    const pressed = () => sw.root.querySelector('[aria-pressed="true"]')?.getAttribute("data-mode");
    expect(pressed()).toBe("diff");
    sw.root.querySelector<HTMLButtonElement>('[data-mode="rich"]')?.click();
    expect(onSelect).toHaveBeenCalledWith("rich");
  });
});
