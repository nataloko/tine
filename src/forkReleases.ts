// FORK (nataloko): the fork's own builds (the mine-v* tags) are published on
// the fork's GitHub releases page. The update offer (src/update.ts) links there
// as its second button, beside upstream's "Download manually", which opens
// upstream's releases page. The offer is for an UPSTREAM release (the cue to
// sync the fork), so the fork's matching build may not exist yet.

import { backend } from "./backend";
import { graphOwner, readOwned } from "./owned";
import { reportUiFailure } from "./uiFailure";

export const FORK_RELEASES_PAGE = "https://github.com/nataloko/tine/releases";

/** The update offer's second toast action: open the fork's releases page. */
export function forkReleasesAction(): { label: string; run: () => void } {
  return { label: "Fork on GitHub", run: openForkReleases };
}

// Under an owner (I-20, src/lateLanding.guard.test.ts), not upstream's pinned
// `openReleases` exemption: a failure is reported while the graph is still open.
function openForkReleases(): void {
  void readOwned(graphOwner(), backend().openExternal(FORK_RELEASES_PAGE))
    .catch((error) => reportUiFailure("external-link", error));
}
