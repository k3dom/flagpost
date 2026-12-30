# Flagpost

Chrome extension for X (Twitter) that

- shows a flag next to usernames for the country X lists as "Account based in",
  or a globe where the account shows only a region
- blocks posts from the countries and regions you pick, either covered with a
  View button or hidden completely

## Install

```sh
direnv allow
pnpm install
pnpm build
```

Then open `chrome://extensions`, turn on Developer mode, choose **Load
unpacked** and pick `.output/chrome-mv3`. `pnpm dev` starts a Chromium with the
extension that reloads on changes.

On NixOS, the flake's default package is the unpacked extension. Pass it to
Chromium with home-manager:

```nix
programs.chromium.commandLineArgs = [
  "--load-extension=${inputs.flagpost.packages.${system}.default}"
];
```

## Limits

- X has no public API for the country, so the extension uses the request behind
  X's own "About this account" page, in your signed-in session.
- X allows about 50 of these lookups in 15 minutes. The extension looks up only
  accounts near the viewport and remembers them for 30 days. Once the limit is
  reached, new accounts show no flag and aren't blocked until it resets.
- X can change its pages and this request at any time. What depends on them is
  in `src/x-api.ts` and `src/entrypoints/content/page.ts`.
