"""Refresh the public Scholar profile and each verified project repository."""
import json
import os
import re
from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser
from http.client import HTTPException
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from urllib.request import Request, urlopen

PROFILE = "EuOmru0AAAAJ"
SCHOLAR = f"https://scholar.google.com/citations?user={PROFILE}&hl=en&pagesize=100"
SNAPSHOT = Path(__file__).resolve().parents[1] / "assets" / "metrics.json"

# Match full titles when Google indexes a new version under a different ID.
TITLES = {
    "pvgt": "PVGT: Pixel-Aware Visual Geometry Transformer for Feed-Forward 3D Reconstruction",
    "panovggt": "PanoVGGT: Feed-Forward 3D Reconstruction from Panoramic Imagery",
    "aerialgo": "AerialGo: Walking-through City View Generation from Aerial Perspectives",
    "stateweaver": "StateWeaver: Multi-Agent Coordination of Story-State Transitions for Long-Horizon Video Generation",
    "causal-4d": "Causal Spatiotemporal State Evolution for Monocular 4D Reconstruction",
    "hiqgs": "HiQGS: Hierarchical Spatiotemporal Querying for Feed-Forward Gaussian Reconstruction",
}
REPOS = {
    "pvgt": "YijingGuo-June/PVGT",
    "panovggt": "YijingGuo-June/PanoVGGT",
    "stateweaver": "ghost233lism/StateWeaver",
}


class ScholarRows(HTMLParser):
    """Keep only complete rows and the fields used by the public profile tables."""
    def __init__(self):
        super().__init__()
        self.rows = []
        self.row = self.cell = None

    def handle_starttag(self, tag, attrs):
        if tag == "tr":
            self.row, self.cell = {}, None
        if self.row is None or tag not in ("td", "a"):
            return
        attrs = dict(attrs)
        for key in (attrs.get("class") or "").split():
            if key in ("gsc_rsb_f", "gsc_rsb_std", "gsc_a_at", "gsc_a_ac"):
                # The first numeric column contains the all-time total.
                self.cell = {"tag": tag, "href": attrs.get("href"), "text": ""}
                self.row.setdefault(key, self.cell)
                break

    def handle_data(self, data):
        if self.cell is not None:
            self.cell["text"] += data

    def handle_endtag(self, tag):
        if self.cell and tag == self.cell["tag"]:
            self.cell = None
        if tag == "tr" and self.row is not None:
            self.rows.append(self.row)
            self.row = self.cell = None


def normalized(title):
    return re.sub(r"[^a-z0-9]", "", title.lower())


def count(text):
    value = text.strip()
    if not re.fullmatch(r"[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+", value):
        raise ValueError("Invalid citation count")
    return int(value.replace(",", ""))


def query(cell, key):
    return parse_qs(urlsplit(cell["href"] or "").query).get(key, [""])[0]


def parse_scholar(html, previous):
    parser = ScholarRows()
    parser.feed(html)
    parser.close()
    total = None
    articles = {}
    for row in parser.rows:
        if row.get("gsc_rsb_f", {}).get("text", "").strip() == "Citations" and "gsc_rsb_std" in row:
            total = count(row["gsc_rsb_std"]["text"])
        title, cited = row.get("gsc_a_at"), row.get("gsc_a_ac")
        if not title or not cited:
            continue
        article_id = query(title, "citation_for_view")
        if not re.fullmatch(PROFILE + r":[a-zA-Z0-9_-]+", article_id):
            continue
        # A genuinely uncited paper has an explicit empty link. A missing or
        # malformed number on an active link must never replace a saved value.
        try:
            citations = 0 if cited["href"] == "" and not cited["text"].strip() else count(cited["text"])
        except ValueError:
            continue
        fields = {"citations": citations, "scholarId": article_id}
        cites = query(cited, "cites")
        if re.fullmatch(r"[0-9]+", cites):
            fields["citedBy"] = cites
        articles[article_id] = normalized(title["text"]), fields

    matches = {}
    for key, title in TITLES.items():
        saved_id = previous.get(key, {}).get("scholarId")
        if saved_id in articles:
            matches[key] = articles[saved_id][1]
        else:
            candidates = [data for name, data in articles.values() if name == normalized(title)]
            if len(candidates) == 1:
                matches[key] = candidates[0]
    if total is None or not matches:
        raise ValueError("Could not verify the profile")
    return total, matches


def download(request):
    with urlopen(request, timeout=15) as response:
        return response.read().decode(response.headers.get_content_charset() or "utf-8")


def fetch_stars(repo):
    request = Request(f"https://api.github.com/repos/{repo}", headers={"Accept": "application/vnd.github+json"})
    token = os.getenv("GITHUB_TOKEN")
    if token:
        request.add_unredirected_header("Authorization", f"Bearer {token}")
    info = json.loads(download(request))
    if not isinstance(info, dict) or str(info.get("full_name")).lower() != repo.lower():
        raise ValueError("Unexpected repository")
    stars = info.get("stargazers_count")
    if type(stars) is not int or stars < 0:
        raise ValueError("Invalid star count")
    return stars


def refresh(snapshot, today):
    papers = snapshot["papers"]
    updated = False
    try:
        total, matches = parse_scholar(download(SCHOLAR), papers)
    except (OSError, HTTPException, ValueError) as exc:
        print(f"::warning::Scholar unavailable ({type(exc).__name__}). Keeping saved citations.")
    else:
        snapshot["scholar"] = {"citations": total, "updated": today}
        print(f"Google Scholar profile verified ({len(matches)} matched articles, {total} citations).")
        for key, values in matches.items():
            paper = papers.setdefault(key, {})
            if "citedBy" not in values:
                paper.pop("citedBy", None)
            paper.update(values, scholarUpdated=today)
        for key in TITLES.keys() - matches.keys():
            print(f"::warning::No confirmed Scholar row for {key}. Keeping saved citations.")
        updated = True

    for key, repo in REPOS.items():
        paper = papers.setdefault(key, {})
        if paper.get("repo") != repo:
            paper.pop("stars", None)
            paper.pop("starsUpdated", None)
            paper["repo"] = repo
        try:
            stars = fetch_stars(repo)
        except (OSError, HTTPException, ValueError) as exc:
            print(f"::warning::GitHub unavailable for {repo} ({type(exc).__name__}). Keeping saved stars.")
        else:
            paper.update(stars=stars, starsUpdated=today)
            updated = True
    return updated


if __name__ == "__main__":
    data = json.loads(SNAPSHOT.read_text(encoding="utf-8")) if SNAPSHOT.exists() else {"scholar": {}, "papers": {}}
    date = datetime.now(timezone(timedelta(hours=8))).date().isoformat()
    if not refresh(data, date):
        raise SystemExit("All upstream requests failed. Previous snapshot left intact.")
    SNAPSHOT.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
