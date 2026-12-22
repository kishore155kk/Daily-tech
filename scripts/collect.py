import hashlib
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urljoin

import feedparser
import requests
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = ROOT / "config" / "sources.json"
OUTPUT_PATH = ROOT / "data" / "latest.json"

HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; GlobalEngineeringWatch/1.0; +https://github.com/)"
}


def clean_html(raw: str) -> str:
    if not raw:
        return ""
    text = BeautifulSoup(raw, "html.parser").get_text(" ", strip=True)
    return re.sub(r"\s+", " ", text)[:340]


def make_id(source_id: str, link: str, title: str) -> str:
    digest = hashlib.sha256(f"{source_id}|{link}|{title}".encode("utf-8")).hexdigest()
    return digest[:16]


def parse_rss(source: dict) -> list[dict]:
    resp = requests.get(source["url"], headers=HEADERS, timeout=25)
    resp.raise_for_status()
    feed = feedparser.parse(resp.content)
    items = []
    for entry in feed.entries[:25]:
        title = clean_html(entry.get("title", "Untitled"))
        link = entry.get("link", source["url"])
        summary = clean_html(entry.get("summary") or entry.get("description") or "")
        published = entry.get("published") or entry.get("updated") or datetime.now(timezone.utc).isoformat()
        items.append(
            {
                "id": make_id(source["id"], link, title),
                "title": title,
                "summary": summary,
                "url": link,
                "source": source["name"],
                "category": source["category"],
                "region": source["region"],
                "published": published,
                "origin": "github-action",
            }
        )
    return items


def parse_html_links(source: dict, keyword_filter: tuple[str, ...]) -> list[dict]:
    resp = requests.get(source["url"], headers=HEADERS, timeout=25)
    resp.raise_for_status()
    soup = BeautifulSoup(resp.text, "html.parser")
    items = []
    seen = set()
    for a in soup.find_all("a", href=True):
        text = clean_html(a.get_text(" ", strip=True))
        if len(text) < 12:
            continue
        href = urljoin(source["url"], a["href"])
        if href in seen:
            continue
        if keyword_filter and not any(k in text.lower() or k in href.lower() for k in keyword_filter):
            continue
        seen.add(href)
        items.append(
            {
                "id": make_id(source["id"], href, text),
                "title": text,
                "summary": f"Official notice or journal listing from {source['name']}.",
                "url": href,
                "source": source["name"],
                "category": source["category"],
                "region": source["region"],
                "published": datetime.now(timezone.utc).isoformat(),
                "origin": "github-action",
            }
        )
        if len(items) >= 20:
            break
    return items


def main() -> None:
    config = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    all_items = []
    errors = []

    for source in config.get("sources", []):
        try:
            stype = source.get("type", "rss")
            if stype == "rss":
                all_items.extend(parse_rss(source))
            elif stype == "html_ipindia":
                all_items.extend(parse_html_links(source, ("journal", "patent", "pdf", "issue", "official")))
            elif stype == "html_cnipa":
                all_items.extend(parse_html_links(source, ("patent", "invention", "202", "pct", "exam")))
        except Exception as exc:
            errors.append({"source": source["id"], "error": str(exc)})

    deduped = []
    seen_ids = set()
    for item in all_items:
        if item["id"] not in seen_ids:
            seen_ids.add(item["id"])
            deduped.append(item)

    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "mode": "scheduled-collector",
        "total_items": len(deduped),
        "errors": errors,
        "items": deduped,
    }
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_PATH.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Collected {len(deduped)} items with {len(errors)} source warnings.")


if __name__ == "__main__":
    main()
