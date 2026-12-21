# software.withsasquatch.com

GitHub Pages serves this repository at https://software.withsasquatch.com. Each app has a folder:

- `samegoat/`: built by `scripts/build-site.py` in the SameGoat repository. Don't edit it by hand;
  change the Markdown there and rebuild with
  `python3 scripts/build-site.py <this checkout>/samegoat`.

The root page lists the apps. Its look comes from `css/site.css`, `js/site.js` and `fonts/`,
copied from the www.withsasquatch.com site (beauregardhenry/beauregardhenry.github.io); copy them
again after changing them there. `css/apps.css` holds the styles for the app list.
