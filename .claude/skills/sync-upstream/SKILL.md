---
name: sync-upstream
description: Pull a new upstream Tine release into the `mine` fork — review conflicts and feature overlap, merge the release tag, verify, push, and kick off a mine-v* build. Auto-proceeds when the merge is clean; stops for the maintainer only on a real conflict or a feature overlap. Use when upstream martinkoutecky/tine cuts a new release (e.g. the "newer Tine available" toast fires) and you want it merged into your fork.
---

# Sync an upstream release into `mine`

This fork (`nataloko/tine`) carries personal features on top of upstream
`martinkoutecky/tine`. This skill brings a new upstream **release** into the fork's
integration branch and ships a build — reviewing first, and only stopping for a human
when there's something to decide.

## Setup this assumes
- Remotes: **`origin`** = upstream (`martinkoutecky/tine`), **`fork`** = `nataloko/tine`.
- **`mine`** = integration branch (upstream `master` + all fork features); builds ship from here.
- **`feat/*`** = clean per-feature branches — **never touched** by this skill.
- **Fork ADRs** live on a separate track under **`docs/adr/mine/`** (`0001+`, own README index),
  NOT interleaved with upstream's `docs/adr/` numbering — so upstream's sequential ADRs never
  collide. A synced upstream ADR just slots into the main `docs/adr/` track (auto-merges — the fork
  has no rows there to conflict); new fork ADRs go in `docs/adr/mine/`. (If an old sync ever left a
  fork ADR on an upstream-range number, move it to `mine/` and fix its cross-refs — never renumber
  into upstream's range.)
- Releases: a **`mine-v*`** tag triggers `.github/workflows/personal-build.yml` (AppImage + Windows).
- Fork feature surfaces (used by the overlap scan). **Never hand-maintain this list** — it
  went stale twice and both times a fork surface (`src/update.ts` in v0.6.91,
  `src/components/AboutTab.tsx` / `src/mock.ts` / `src/persistence.ts` in v0.6.94) was missing
  from it. Step 2 derives it. Two categories:
  - **Shared** — exists upstream AND carries fork edits on top. These are the files that can
    interact silently, so every one upstream touched must be read. Currently ~20 files, from
    the obvious (`Block.tsx`, `Settings.tsx`, `update.ts`, `app.css`) to easily-forgotten ones
    (`AboutTab.tsx`, `ui.ts`, `App.tsx`, `main.tsx`,
    `settingsSearch.ts`, `src/document/host/wiring.ts`, `scripts/lib/og-enforcement.mjs`,
    `src-tauri/src/lib.rs`, `src-tauri/src/command_surface.rs`, `tauri.conf.json`, the
    localization files `src/i18n/literals-baseline.json`, `src/i18n/messages.gen.ts` and
    `src/i18n/locales/zh-CN/.source-hashes.json`, and since 0.9 the guard pins
    `crates/tine-store/tests/write_sites.toml`, `scripts/lib/ui-census-budget.mjs` and
    `src/fixtures/release-icon-config.json`; see `AGENTS.md` for how each is re-derived).
  - **Fork-only** — upstream has never seen these, so they can never conflict:
    `src/bulletThreading.ts`, `src/git.ts`(+test), `src/gitBackend.ts`, `src/gitSaves.ts`,
    `src/components/ExtrasTab.tsx`, `src/components/block/*`, `src/styles/mine.css`,
    `src/forkReleases.ts`, `src/components/toastSecondaryAction.tsx`(+test),
    `src-tauri/src/git.rs`, `src-tauri/nsis/installer.nsi`.

## Policy
**Auto-proceed when clean; stop only when there's something to decide.** "Clean" = the merge
preview has **zero conflicts** AND **no upstream commit reimplements a fork feature** AND
**every shared-surface change was read and is compatible with what the fork does there**.
Anything else → STOP, show the maintainer what's wrong, and ask how to resolve before mutating
anything. A shared-surface change that merges cleanly but changes fork behavior is not a
blocker for the merge — report it, finish the sync, then fix it as a follow-up commit.

---

## Step 1 — Identify the target (read-only)
```bash
git fetch origin --tags
gh release view --repo martinkoutecky/tine --json tagName,name --jq '.name, .tagName'
```
The **sync target is the release tag** (e.g. `v0.5.0`), NOT `origin/master` — master carries
post-release housekeeping (website/flatpak/their-CI/docs) the fork doesn't want. Confirm the tag
is newer than what `mine` already has.

**Then check the tag descends from the last release `mine` synced** — it usually does, but
v0.7.0 did not: upstream cut it from a separate Beta line that split off master months
earlier, then joined it to master in one merge commit that takes the release tree wholesale
("Master's 0.6.x code is superseded"). Merging such a tag directly gives a months-old merge
base, and git then silently weaves superseded code into the new line wherever it auto-merges.
```bash
PREV=$(git describe --tags --abbrev=0 --match 'v*' mine)   # last release synced
git merge-base --is-ancestor "$PREV" "$TAG" && echo "normal sync" || {
  # Upstream's own join of $TAG into master: a merge commit whose second parent is $TAG.
  git log --merges --format='%h %p %s' --ancestry-path "$TAG"..origin/master | tail -3
}
```
If the tag is not a descendant, merge **upstream's join commit** instead (v0.7.0: `84f4de34a`).
Its base with `mine` is `$PREV`, so only the fork's own changes replay. Check with
`git diff --stat "$TAG" <join>` that the join adds nothing over the tag but history and publishing
paths (`website/`, `docs/releases/`, `fastlane/`, CHANGELOG) — `mine` already carries those. Use
that commit as `$TAG` for the rest of this skill, and say so at the Step 3 gate: it is a decision
for the maintainer, never a silent substitution.

## Step 2 — Review (read-only; mutate nothing yet)
```bash
TAG=v0.5.0                                   # the release tag from step 1
BASE=$(git merge-base mine "$TAG")
git log --oneline "$BASE".."$TAG"            # what's new upstream
git diff --stat "$BASE" "$TAG" | tail -1     # scope
# Conflict preview — empty output after the tree line == clean:
git merge-tree --write-tree --name-only mine "$TAG"
# Files changed by BOTH sides SINCE BASE (the possible *conflict* points):
comm -12 <(git diff --name-only "$BASE" mine | sort) <(git diff --name-only "$BASE" "$TAG" | sort)

# Fork SHARED surfaces upstream touched this release (the possible *interaction* points).
# DERIVED, never hand-listed: every file the fork edits that also exists upstream. `$BASE` is
# the last upstream state `mine` was synced to, so `$BASE..mine` is exactly the fork's own work.
# NOT a subset of the line above — it catches surfaces `comm` misses, so run both:
SHARED=$(git diff --name-only "$BASE" mine -- src/ src-tauri/ crates/ scripts/ \
  | while read -r f; do git cat-file -e "$TAG:$f" 2>/dev/null && echo "$f"; done)
git diff --stat "$BASE" "$TAG" -- $SHARED

# Did upstream reimplement a fork feature? Any hit here needs reading in full:
git diff "$BASE" "$TAG" | grep -inE 'bulletThread|bullet threading|thread-svg|--thread-color|loadHljs|calcSource|enteredCalc|notePublication|c\.published\(|updateMode|downloadAndInstall|createUpdaterArtifacts|updater.*endpoints|"extras"|gitStatus|KNOWN_COMMANDS|dataRev|onChangeKeysFlushed'

# Upstream's own git feature (ADR 0078, since 0.9) is a KNOWN overlap that the fork keeps
# its own version of ONLY because upstream's lacks SSH (see AGENTS.md, Git integration).
# Every sync, check for parity: what upstream changed in it, and whether SSH, ssh-agent or
# the system credential helper appeared. Report the result at the Step 3 gate even when
# nothing changed ("upstream git: still HTTPS-token only"); once it reaches parity, ask the
# maintainer about retiring the fork's.
git log --oneline "$BASE".."$TAG" -- src-tauri/src/owner/git_* src-tauri/src/git_settings.rs \
  src-tauri/src/git_setup.rs docs/adr/0078-git-autocommit-and-sync.md src/components/GitAutocommitSetting.tsx
git diff "$BASE" "$TAG" -- src-tauri/src/owner/git_sync* docs/adr/0078-git-autocommit-and-sync.md \
  | grep -inE '^\+.*(ssh|credential.helper|ssh-agent|libssh|known_hosts)' | head -20
```
Then judge three things:
- **Conflicts:** does `merge-tree` list any conflicted files?
- **Feature overlap:** do any of the new commits (subjects + diffs) touch the fork feature
  surfaces above — i.e. did upstream implement something the fork already added?
- **Silent interaction:** for every shared surface in the `git diff --stat` above, read
  upstream's change against what the fork does in that file — *even when it auto-merges
  and even when it is absent from the `comm` list*. **The trap:** `comm` only catches files
  both sides changed *since BASE*. A fork edit made in an earlier sync is already inside
  BASE, so a file the fork owns behavior in looks upstream-only, merges without a murmur,
  and changes fork behavior anyway. That is exactly how v0.6.91's GH #241 patch to
  `src/update.ts` — an error toast on a self-update path this build can never take —
  reached `mine` unnoticed by every mechanical check.
- **Dep/pin check:** did `package.json` / `Cargo.*` change (→ reinstall)? did the lsdoc pin
  (`crates/tine-core/Cargo.toml`) or `src/render/wasm/` change (→ `npm run build:wasm` + wasm-pin)?
  Did `@tauri-apps/cli` change version in `package-lock.json` (→ re-vendor
  `src-tauri/nsis/installer.nsi` at the matching `tauri-cli-v*` tag; see `AGENTS.md`)? No local
  gate builds the NSIS installer, so a stale template only fails in the Windows build.
- **Size check:** upstream's 1,500-line cap (`src/ogEnforcement.test.ts`) can break on a
  merge that git reports clean, when upstream fills a file the fork also adds lines to.
  v0.7.2 did exactly that to `src/backend.ts` (upstream 1,500 + fork 3), so the fork moved
  its git methods out. Run the ratchet's own rule over the merged shared surfaces:
  ```bash
  T=$(git merge-tree --write-tree mine "$TAG" | head -1)
  node -e 'import("./scripts/lib/og-enforcement.mjs").then((m) => {
    const git = (rev, f) => { try { return m.lines(require("node:child_process").execFileSync("git", ["show", `${rev}:${f}`],
      { encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "ignore"] })); } catch { return undefined; } };
    const current = {}, baseline = {};
    for (const f of process.argv.slice(2).filter(m.isProduction)) {
      current[f] = git(process.argv[1], f); baseline[f] = git(m.BASE, f);
      if (current[f] === undefined) delete current[f];
    }
    try { m.checkSizeRatchet(current, baseline); console.log("size ratchet: ok"); } catch (e) { console.log(e.message); }
  })' "$T" $SHARED
  ```
  Anything but `size ratchet: ok` fails the gate later: treat it like a conflict and STOP.

## Step 3 — Decision gate
- **CLEAN** (no conflicts AND no overlap AND the tag descends from the last synced release)
  → continue to Step 4 automatically. Report a one-paragraph
  summary of what's being pulled in (commit count, notable fixes, version bump).
- **DIRTY** (conflicts OR a feature overlap) → **STOP.** Present the conflicted files and/or the
  overlapping commits and ask the maintainer how to resolve. Resolution guidance:
  - `src-tauri/tauri.conf.json`: keep **upstream's `version`/`versionCode`** and endpoint, keep the
    **fork's** `createUpdaterArtifacts: false` and NSIS `template` beside upstream's bundle keys.
  - Additive changes to a shared file (e.g. `app.css`, `Block.tsx`, `App.tsx`): keep both.
  - If upstream **reimplemented a fork feature**, drop the fork's now-redundant version during the
    merge (and note it for removing the corresponding `feat/*` branch).

## Step 4 — Merge + verify
```bash
git checkout mine
git merge --no-edit "$TAG"                   # clean path: a merge commit, no prompts
source scripts/env.sh
npm install                                  # if package.json changed
node scripts/check-wasm-pin.mjs
npx tsc --noEmit
npm test   # on this host run its parts as AGENTS.md lists them (decoder SDK, gcc, worker cap)
# Upstream's Rust gate is whatever ci.yml's "Rust core tests" step runs. At v0.7.0:
nix-shell -p cargo rustc gcc pkg-config \
  --run 'TMPDIR=/tmp cargo test --no-fail-fast -p tine-core -p tine-store -p tine-graph-features'
# (TMPDIR=/tmp: a checkpoint golden-digest test fails under nix-shell's own TMPDIR.)
npm run build
# Upstream's "App crate tests" step (0.8+; needs the build above and the WebKit/GTK libs):
nix-shell -p cargo rustc gcc pkg-config webkitgtk_4_1 gtk3 librsvg glib cairo pango gdk-pixbuf atk libsoup_3 openssl \
  --run 'cargo test --no-fail-fast -p tine --lib'
```
Any gate failure → **STOP and report** (this is where upstream changes to shared files like
`facets.ts`/`store.ts`/`model.rs` surface a semantic break). Sanity-check the merge kept both
sides: `grep -E '"version"|createUpdaterArtifacts|endpoints|nsis' src-tauri/tauri.conf.json` (upstream's
version, `createUpdaterArtifacts: false`, upstream's stable endpoint, the fork's NSIS template).

> **The Rust gate follows upstream's CI, not a fixed command.** Through v0.6.987 it was the
> cargo-nextest contract script (`scripts/tine-core-nextest-contract.mjs`, nextest pinned to
> exactly 0.9.143), because the bare `cargo test -p tine-core` of that line hung on its pre-0.7
> sync oracle. The 0.7 line deleted that oracle and the script, and its `ci.yml` runs plain
> `cargo test --no-fail-fast` over the core crates. Re-read `ci.yml` each sync. If the nextest
> contract ever returns: nixpkgs' cargo-nextest version may lag the pin, and the official
> prebuilt binary needs `patchelf --set-interpreter $(cat $NIX_CC/nix-support/dynamic-linker)`
> before NixOS can exec it (re-run after a nix garbage collection).
>
> Known upstream slip: a patch release sometimes bumps `version` in `tauri.conf.json` but forgets the
> Android `bundle.android.versionCode`, so `src/version-code.test.ts` fails (versionCode must equal
> `major*1_000_000 + minor*1_000 + patch`, e.g. `0.5.1` → `5001`). Fix it by bumping versionCode to the
> derived value (a 1-line correction; harmless — the fork ships AppImage + Windows, not F-Droid) and note it.
>
> Fork **backend** changes: the core `cargo test` compiles ONLY the core crates, NOT `src-tauri/`
> (the `tine` app crate). So if an upstream refactor forces a change to a fork `src-tauri/src/*.rs`
> (e.g. `git.rs` when upstream reshaped `AppState`), a compile break there is invisible to the gates
> above and only surfaces in the GitHub build. Since 0.8 the app crate test step above compiles it
> (and checks `command_surface.rs` lists the fork's git commands); without the WebKit/GTK libs, at
> least run
> `nix-shell -p cargo rustc gcc pkg-config webkitgtk_4_1 gtk3 librsvg glib cairo pango gdk-pixbuf atk libsoup_3 openssl --run 'cargo check -p tine'`

## Step 5 — Push + build
```bash
VER=$(grep -m1 '"version"' src-tauri/tauri.conf.json | grep -oE '[0-9]+\.[0-9]+\.[0-9]+')
git push fork mine
git tag "mine-v$VER" -m "Personal build off mine at upstream v$VER"
git push fork "mine-v$VER"
```
Watch the run (`gh run watch <id> --repo nataloko/tine --exit-status`), then report the release
link (`https://github.com/nataloko/tine/releases/tag/mine-v$VER`) and its assets. If a `mine-v$VER`
tag already exists (a re-run of the same upstream version), suffix it: `mine-v$VER-2`, `-3`, …

## Guardrails
- Read-only until the Step 3 gate clears. Only `mine` is mutated — never the `feat/*` branches.
- Never force-push `mine`. The build fires **only** on the `mine-v*` tag push.
- Merge the **tag**, not `origin/master`. Keep the merge (not rebase) — `mine` has released tags
  in its history.
