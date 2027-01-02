# software.withsasquatch.com

GitHub Pages serves this repository at https://software.withsasquatch.com. Each app has a folder:

- `samegoat/`: built by `scripts/build-site.py` in the SameGoat repository. Don't edit it by hand;
  change the Markdown there and rebuild with
  `python3 scripts/build-site.py <this checkout>/samegoat`.
- `makingroceries/`: built the same way by `scripts/build-site.py` in the makingroceries repository,
  with `python3 scripts/build-site.py <this checkout>/makingroceries`.
- `kistulentz/`: built the same way by `scripts/build-site.py` in the kistulentz repository, from its
  `PRIVACY.md` and `docs/support.md`, with `python3 scripts/build-site.py <this checkout>/kistulentz`.
- `lanternriver/`: built the same way by `scripts/build-site.py` in the lantern-river repository, with
  `python3 scripts/build-site.py <this checkout>/lanternriver`.
- `turningtides/`: built the same way by `scripts/build-site.py` in the slack-tide repository (the game's first name), with
  `python3 scripts/build-site.py <this checkout>/turningtides`.
- `starfishcove/`: Turning Tides' pages under its old name. Version 1.0.0 links to them, so they stay as they are.
- `votivemountain/`: written by hand, with pictures from the votive-mountain repository's `tools/take_screenshots.tscn` and
  `docs/app-store`. `mountain.js` plays three of the game's mountains (1, 5 and 11), which are copied from its `data/climbs.json`
  into `index.html`; its rules are a port of `game/climb_model.gd`, so a change to either there has to be made here too.
  The game isn't out yet: a comment at the top of `index.html` says where its App Store link goes. The game's
  Settings link to the privacy policy, so that address stays as it is.
- `isdi/`: a copy of the www.withsasquatch.com landing page as of December 21, 2026. It uses the
  shared `css/site.css`, `js/site.js` and `fonts/`. The scorecard numbers are in both the page and
  `js/site.js`; update them together from the ISDi release notes.

The root page lists the apps. Its look comes from `css/site.css`, `js/site.js` and `fonts/`,
copied from the www.withsasquatch.com site (beauregardhenry/beauregardhenry.github.io); copy them
again after changing them there. `css/apps.css` holds the styles for the app list.

Merging to `main` publishes the site, so `.github/check_site.py` runs on every pull request: links and
images, the pages each app must have, and basic HTML. Run it here with `python3 .github/check_site.py`.
When you add an app, add its folder to `APPS` in that file.
