# Global Engineering, Medical & Patent Watch

A self-hosted, static-first feed aggregator built for GitHub Pages and iOS Safari that surfaces daily global patents (**China, India, US, Europe**) alongside unfiltered **Mechanical Engineering, Robotics, Medical & Biotech Inventions, Mathematics, Physics, and Computer Science** research.

## Key Features

1. **In-App `+ Add Source` Link Pasting:**
   - Tap **+ Add Source** directly inside the web app or iPhone Home Screen app to paste any new RSS/Atom feed URL, assign it a category and region, and fetch it immediately.
   - Custom sources are saved in your browser `localStorage` and included automatically every time you tap **Fetch Live Now**.

2. **Medical & Biotech Inventions Built In:**
   - Dedicated **Medical & Biotech Inventions** filter tracking **The Lens Global Medical Device & Surgical Robot Patents**, **arXiv Medical Physics (`physics.med-ph`)**, **arXiv Quantitative Bioengineering (`q-bio.QM`)**, **Medgadget**, and **NIH Research Matters**.

3. **Two-Mode Fetch (Safari Live + GitHub Actions Daily Scraper):**
   - **Fetch Live Now:** Pulls all built-in and user-pasted RSS feeds directly in Safari.
   - **Scheduled Daily Collector + Run Server Scrape:** `.github/workflows/daily.yml` runs `scripts/collect.py` daily to scrape HTML-only official portals (**IP India Official Patent Journal** and **CNIPA**) into `data/latest.json`.
