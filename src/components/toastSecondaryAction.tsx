// FORK (nataloko): a toast's optional second button (`Toast.secondaryAction`
// in src/toasts.ts), drawn right after upstream's action button with the same
// look and behavior: it runs, then dismisses the toast. Only the update offer
// uses it (src/forkReleases.ts).

import { Show, type JSX } from "solid-js";
import { render } from "../i18n";
import { dismissToast, toUiText, type Toast } from "../toasts";

export function ToastSecondaryAction(props: { toast: Toast }): JSX.Element {
  return (
    <Show when={props.toast.secondaryAction}>
      {(action) => (
        <button
          class="toast-action"
          onClick={(e) => {
            e.stopPropagation();
            action().run();
            dismissToast(props.toast.id);
          }}
        >
          {render(toUiText(action().label))}
        </button>
      )}
    </Show>
  );
}
