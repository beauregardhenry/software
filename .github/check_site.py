#!/usr/bin/env python3
"""Checks the site before it is published: links, images, the pages each app must have, basic HTML.

    python3 .github/check_site.py

Only files Git knows about count, because only those are published. Links to other websites are
not followed: they would fail whenever someone else's site is down.
"""
import posixpath
import re
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

HOST = "software.withsasquatch.com"
# App Store listings point at these. Add each new app here.
APPS = ["samegoat", "makingroceries", "kistulentz", "lanternriver", "turningtides"]
# Off the front page, but an app still links to them: Starfish Cove 1.0.0, now called Turning Tides.
KEPT = ["starfishcove"]
# No front page yet, but the App Store and the game link to their privacy policy and support.
# Move a game to APPS once it has a front page.
PAGES_ONLY = ["votivemountain"]
VOID = set("area base br col embed hr img input link meta source track wbr".split())
URLS = {"href", "src", "poster"}


class Page(HTMLParser):
    def __init__(self, text):
        super().__init__()
        self.links, self.ids, self.open, self.problems = [], set(), [], []
        self.title = ""
        self.feed(text)
        self.close()
        for tag, line in self.open:
            self.problems.append(f"line {line}: <{tag}> is never closed")
        if not self.title.strip():
            self.problems.append("no title")

    def attributes(self, attrs):
        line = self.getpos()[0]
        for name, value in attrs:
            if name in ("id", "name") and value:
                self.ids.add(value)
            elif name in URLS:
                self.links.append((line, value or ""))
            elif name == "srcset":
                self.links += [(line, part.split()[0]) for part in (value or "").split(",") if part.strip()]

    def handle_starttag(self, tag, attrs):
        self.attributes(attrs)
        if tag not in VOID:
            self.open.append((tag, self.getpos()[0]))

    def handle_startendtag(self, tag, attrs):
        self.attributes(attrs)

    def handle_endtag(self, tag):
        if tag in VOID:
            return
        if self.open and self.open[-1][0] == tag:
            self.open.pop()
        elif any(tag == t for t, _ in self.open):
            while self.open[-1][0] != tag:
                t, line = self.open.pop()
                self.problems.append(f"line {line}: <{t}> is never closed")
            self.open.pop()
        else:
            self.problems.append(f"line {self.getpos()[0]}: </{tag}> closes nothing")

    def handle_data(self, data):
        if [t for t, _ in self.open] == ["html", "head", "title"]:
            self.title += data


def main():
    listed = subprocess.run(["git", "ls-files", "-z"], capture_output=True, text=True, check=True).stdout
    files = {f for f in listed.split("\0") if f and Path(f).is_file()}
    pages = {f: Page(Path(f).read_text(encoding="utf-8")) for f in sorted(files) if f.endswith(".html")}
    problems = [f"{f}: {p}" for f, page in pages.items() for p in page.problems]
    links = 0

    def follow(source, line, url):
        """What is wrong with a link, if anything."""
        nonlocal links
        parts = urlsplit(url.strip())
        if parts.scheme not in ("", "http", "https") or (parts.netloc and parts.netloc != HOST):
            return
        links += 1
        path = unquote(parts.path)
        if parts.netloc and not path:
            path = "/"
        # "/x" is from the top of the site, anything else from the folder the file is in
        target = posixpath.normpath(posixpath.join("/", posixpath.dirname(source), path)).lstrip("/") if path else source
        if path and (path.endswith(("/", "/.", "/..")) or path in (".", "..") or not target):
            target = posixpath.join(target, "index.html")
        elif target not in files and posixpath.join(target, "index.html") in files:
            target = posixpath.join(target, "index.html")
        if target not in files:
            problems.append(f"{source}: line {line}: {url} leads to {target}, which doesn't exist")
        elif parts.fragment and target in pages and parts.fragment not in pages[target].ids | {"top"}:
            problems.append(f"{source}: line {line}: {url}: {target} has nothing with that id")

    for f, page in pages.items():
        for line, url in page.links:
            follow(f, line, url)
    for f in sorted(files):
        if f.endswith(".css"):
            css = re.sub(r"/\*.*?\*/", lambda m: "\n" * m[0].count("\n"), Path(f).read_text(encoding="utf-8"), flags=re.S)
            for m in re.finditer(r"url\(\s*['\"]?([^'\")]+)", css):
                if not m[1].startswith("#"):
                    follow(f, css.count("\n", 0, m.start()) + 1, m[1])

    needed = ["index.html", "404.html"] + [f"{a}/{p}index.html" for a in APPS + KEPT for p in ("", "privacy/", "support/")]
    needed += [f"{a}/{p}index.html" for a in PAGES_ONLY for p in ("privacy/", "support/")]
    problems += [f"{f} is missing" for f in needed if f not in files]
    front = {url for _, url in pages["index.html"].links} if "index.html" in pages else set()
    problems += [f"index.html: no link to {a}/{p}" for a in APPS for p in ("", "privacy/", "support/") if f"{a}/{p}" not in front]
    if "CNAME" not in files or Path("CNAME").read_text().strip() != HOST:
        problems.append(f"CNAME must say {HOST}, or the site loses its address")

    for p in problems:
        print(p)
    print(f"{len(pages)} pages, {links} links: " + (f"{len(problems)} problems" if problems else "all good"))
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
