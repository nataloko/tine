// FORK (nataloko): a toast's optional second button (toastSecondaryAction.tsx),
// which the update offer uses for the fork's releases page.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { render } from "solid-js/web";
import { pushToast, setToasts, toasts } from "../toasts";
import { Toasts } from "./Toasts";

let dispose: () => void = () => {};
beforeEach(() => {
  setToasts([]);
  const host = document.createElement("div");
  document.body.appendChild(host);
  dispose = render(() => <Toasts />, host);
});
afterEach(() => {
  dispose();
  document.body.innerHTML = "";
  setToasts([]);
});

const buttons = () => [...document.querySelectorAll<HTMLButtonElement>(".toast .toast-action")];

it("draws the second button after the first; it runs only its own action, then dismisses", () => {
  const first = vi.fn(), second = vi.fn();
  pushToast("An update is available.", "info", {
    sticky: true,
    action: { label: "Download manually", run: first },
    secondaryAction: { label: "Fork on GitHub", run: second },
  });
  expect(buttons().map((button) => button.textContent)).toEqual(["Download manually", "Fork on GitHub"]);
  buttons()[1].click();
  expect(second).toHaveBeenCalledOnce();
  expect(first).not.toHaveBeenCalled();
  expect(toasts()).toEqual([]);
});

it("a toast without a second action draws only its own button", () => {
  pushToast("Saved.", "info", { sticky: true, action: { label: "Undo", run: () => {} } });
  expect(buttons().map((button) => button.textContent)).toEqual(["Undo"]);
});
