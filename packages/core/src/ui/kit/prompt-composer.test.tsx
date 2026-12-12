// @vitest-environment happy-dom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { PromptComposer } from "./prompt-composer";

vi.mock("@paper-design/shaders-react", () => ({ Warp: () => null }));

afterEach(cleanup);

it("keeps the focus ring on the rounded field and exposes the hint without animation", () => {
  const { container, getByRole, rerender } = render(<PromptComposer compact placeholder="Change the schedule" />);
  const field = getByRole("textbox");
  const surface = field.closest(".rounded-2xl");
  expect(surface?.classList.contains("focus-within:ring-2")).toBe(true);
  expect(field.getAttribute("placeholder")).toBe("Change the schedule");
  expect(container.querySelector('[style*="gradient"]')).toBeNull();
  rerender(<PromptComposer compact isLoading loadingText="Updating schedule" />);
  expect(getByRole("status").textContent).toBe("Updating schedule");
  expect(field.getAttribute("placeholder")).toBe("");
  expect(field.hasAttribute("readonly")).toBe(true);
  expect(surface?.getAttribute("aria-busy")).toBe("true");
});

it("uses the trimmed minimum for the button and keyboard shortcut", () => {
  const send = vi.fn();
  const { getByRole, rerender } = render(<PromptComposer compact minLength={3} value=" a " onSend={send} />);
  const field = getByRole("textbox");
  expect(getByRole("button").hasAttribute("disabled")).toBe(true);
  fireEvent.keyDown(field, { key: "Enter", metaKey: true });
  expect(send).not.toHaveBeenCalled();
  rerender(<PromptComposer compact minLength={3} value="abc" onSend={send} />);
  expect(getByRole("button").hasAttribute("disabled")).toBe(false);
  fireEvent.keyDown(field, { key: "Enter", metaKey: true });
  expect(send).toHaveBeenCalledTimes(1);
});
