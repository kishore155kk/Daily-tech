const CACHE_KEY = "gew_live_cache_v2";
const CUSTOM_SOURCES_KEY = "gew_custom_sources_v1";
const GH_CFG_KEY = "gew_github_dispatch_cfg";

let allItems = [];
let activeCategory = "All";
let sourcesConfig = { categories: ["All"], sources: [] };

const statusText = document.getElementById("statusText");
const feedContainer = document.getElementById("feedContainer");
const categoryChips = document.getElementById("categoryChips");
const searchInput = document.getElementById("searchInput");
const fetchLiveBtn = document.getElementById("fetchLiveBtn");
const addSourceBtn = document.getElementById("addSourceBtn");
const triggerActionBtn = document.getElementById("triggerActionBtn");
const settingsBtn = document.getElementById("settingsBtn");
const settingsDialog = document.getElementById("settingsDialog");
const addSourceDialog = document.getElementById("addSourceDialog");
const addSourceForm = document.getElementById("addSourceForm");

function setStatus(msg) {
  statusText.textContent = msg;
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str || "";
  return div.innerHTML;
}

function formatDate(raw) {
  if (!raw) return "Recent";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 22);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function getCustomSources() {
  try {
    const raw = localStorage.getItem(CUSTOM_SOURCES_KEY);
    const parsed = JSON.parse(raw || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function saveCustomSources(list) {
  localStorage.setItem(CUSTOM_SOURCES_KEY, JSON.stringify(list));
}

function getAllActiveSources() {
  return [...(sourcesConfig.sources || []), ...getCustomSources()];
}

function populateCategoryDropdown() {
  const select = document.getElementById("customSourceCategory");
  select.innerHTML = "";
  const cats = (sourcesConfig.categories || []).filter((c) => c !== "All");
  cats.forEach((cat) => {
    const opt = document.createElement("option");
    opt.value = cat;
    opt.textContent = cat;
    select.appendChild(opt);
  });
}

function renderCustomSourcesList() {
  const listEl = document.getElementById("customSourcesList");
  const countEl = document.getElementById("customCount");
  const custom = getCustomSources();
  countEl.textContent = String(custom.length);

  if (!custom.length) {
    listEl.innerHTML = `<div class="modal-note">No custom feeds added yet. Paste any RSS link above.</div>`;
    return;
  }

  listEl.innerHTML = custom
    .map(
      (s) => `
      <div class="custom-item">
        <div class="custom-item-info">
          <div class="custom-item-title">${escapeHtml(s.name)} (${escapeHtml(s.category)})</div>
          <div class="custom-item-url">${escapeHtml(s.url)}</div>
        </div>
        <button type="button" class="btn-danger-sm" data-remove-id="${escapeHtml(s.id)}">Remove</button>
      </div>`
    )
    .join("");

  listEl.querySelectorAll("[data-remove-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-remove-id");
      const updated = getCustomSources().filter((s) => s.id !== id);
      saveCustomSources(updated);
      renderCustomSourcesList();
      setStatus("Removed custom source.");
    });
  });
}

function renderChips() {
  categoryChips.innerHTML = "";
  (sourcesConfig.categories || ["All"]).forEach((cat) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip" + (cat === activeCategory ? " active" : "");
    btn.textContent = cat;
    btn.addEventListener("click", () => {
      activeCategory = cat;
      renderChips();
      renderFeed();
    });
    categoryChips.appendChild(btn);
  });
}

function renderFeed() {
  const q = searchInput.value.trim().toLowerCase();
  const filtered = allItems.filter((item) => {
    const catOk = activeCategory === "All" || item.category === activeCategory;
    if (!catOk) return false;
    if (!q) return true;
    return (
      (item.title || "").toLowerCase().includes(q) ||
      (item.summary || "").toLowerCase().includes(q) ||
      (item.source || "").toLowerCase().includes(q) ||
      (item.region || "").toLowerCase().includes(q)
    );
  });

  if (!filtered.length) {
    feedContainer.innerHTML = `<div class="card"><p>No matching items found. Try another filter or tap <strong>Fetch Live Now</strong>.</p></div>`;
    return;
  }

  feedContainer.innerHTML = filtered
    .map(
      (item) => `
      <article class="card">
        <div>
          <div class="card-meta">
            <span class="badge" data-region="${escapeHtml(item.region)}" data-category="${escapeHtml(item.category)}">${escapeHtml(item.category)}</span>
            <span>${escapeHtml(formatDate(item.published))}</span>
          </div>
          <h2><a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.title)}</a></h2>
          <p>${escapeHtml(item.summary || "")}</p>
        </div>
        <div class="card-footer">
          <span>${escapeHtml(item.source)}</span>
          <span>${escapeHtml(item.origin || "snapshot")}</span>
        </div>
      </article>`
    )
    .join("");
}

function mergeItems(existing, incoming) {
  const map = new Map();
  [...incoming, ...existing].forEach((item) => {
    const key = item.url || item.id || item.title;
    if (!map.has(key)) map.set(key, item);
  });
  return Array.from(map.values());
}

async function fetchRssViaRss2Json(source) {
  const proxyUrl = `https://api.allorigins.win/raw?url=${encodeURIComponent(source.url)}`;
  const res = await fetch(proxyUrl);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const xmlText = await res.text();
  const doc = new DOMParser().parseFromString(xmlText, "text/xml");
  if (doc.querySelector("parsererror")) throw new Error("Invalid XML");

  const entries = Array.from(doc.querySelectorAll("item, entry")).slice(0, 15);
  if (!entries.length) throw new Error("No entries found");

  return entries.map((el, idx) => {
    const title = el.querySelector("title")?.textContent?.trim() || "Untitled";
    const linkEl = el.querySelector("link");
    const link = linkEl?.getAttribute("href") || linkEl?.textContent?.trim() || source.url;
    const rawDesc =
      el.querySelector("description, summary, content")?.textContent || "";
    const tmp = document.createElement("div");
    tmp.innerHTML = rawDesc;
    const cleanSummary = (tmp.textContent || "").replace(/\s+/g, " ").trim().slice(0, 320);
    const pubDate =
      el.querySelector("pubDate, published, updated")?.textContent?.trim() ||
      new Date().toISOString();

    return {
      id: `${source.id}-${idx}-${link}`,
      title,
      summary: cleanSummary,
      url: link,
      source: source.name,
      category: source.category,
      region: source.region || "Global",
      published: pubDate,
      origin: source.isCustom ? "custom-live" : "safari-live",
    };
  });
}


async function fetchLiveFeeds(onlySources = null) {
  fetchLiveBtn.disabled = true;
  fetchLiveBtn.textContent = "Fetching...";
  const liveSources = onlySources || getAllActiveSources().filter((s) => s.type === "rss");
  let fetchedItems = [];
  let okCount = 0;

  setStatus(`Fetching ${liveSources.length} live patent, medical & engineering feeds in Safari...`);

  const results = await Promise.allSettled(liveSources.map((s) => fetchRssViaRss2Json(s)));
  results.forEach((result) => {
    if (result.status === "fulfilled") {
      okCount += 1;
      fetchedItems = fetchedItems.concat(result.value);
    }
  });

  if (fetchedItems.length > 0) {
    allItems = mergeItems(allItems, fetchedItems);
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ savedAt: new Date().toISOString(), items: allItems })
    );
    renderFeed();
    setStatus(`Live fetch complete: ${fetchedItems.length} items from ${okCount}/${liveSources.length} sources.`);
  } else {
    setStatus("Could not parse feed URL (verify it is a valid RSS/Atom XML link) or relay temporarily busy.");
  }

  fetchLiveBtn.disabled = false;
  fetchLiveBtn.textContent = "Fetch Live Now";
}

async function triggerGithubWorkflow() {
  const cfg = JSON.parse(localStorage.getItem(GH_CFG_KEY) || "{}");
  if (!cfg.owner || !cfg.repo || !cfg.token) {
    settingsDialog.showModal();
    return;
  }

  triggerActionBtn.disabled = true;
  triggerActionBtn.textContent = "Dispatching...";
  setStatus("Triggering GitHub Actions scraper for IP India, CNIPA & all feeds...");

  try {
    const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/actions/workflows/daily.yml/dispatches`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${cfg.token}`,
        "X-GitHub-Api-Version": "2022-11-28",
      },
      body: JSON.stringify({ ref: "main" }),
    });

    if (res.status === 204) {
      setStatus("GitHub Action started! Wait ~45 seconds, then reload to pull fresh IP India & CNIPA data.");
    } else {
      const errText = await res.text();
      setStatus(`GitHub dispatch failed (${res.status}): ${errText.slice(0, 120)}`);
    }
  } catch (err) {
    setStatus(`Network error triggering GitHub Action: ${err.message}`);
  } finally {
    triggerActionBtn.disabled = false;
    triggerActionBtn.textContent = "Run Server Scrape";
  }
}

async function init() {
  try {
    const cfgRes = await fetch("config/sources.json?t=" + Date.now());
    if (cfgRes.ok) sourcesConfig = await cfgRes.json();
  } catch (_) {}

  renderChips();
  populateCategoryDropdown();

  const cachedRaw = localStorage.getItem(CACHE_KEY);
  if (cachedRaw) {
    try {
      const parsed = JSON.parse(cachedRaw);
      if (Array.isArray(parsed.items) && parsed.items.length) {
        allItems = parsed.items;
        renderFeed();
        setStatus(`Loaded ${allItems.length} cached items (${formatDate(parsed.savedAt)}).`);
      }
    } catch (_) {}
  }

  try {
    const dataRes = await fetch("data/latest.json?t=" + Date.now());
    if (dataRes.ok) {
      const snapshot = await dataRes.json();
      if (Array.isArray(snapshot.items) && snapshot.items.length) {
        allItems = mergeItems(allItems, snapshot.items);
        renderFeed();
        setStatus(`Showing ${allItems.length} items • Snapshot: ${formatDate(snapshot.generated_at)}`);
      }
    }
  } catch (_) {
    if (!allItems.length) setStatus("Offline or snapshot missing. Tap Fetch Live Now.");
  }
}

fetchLiveBtn.addEventListener("click", () => fetchLiveFeeds());
triggerActionBtn.addEventListener("click", triggerGithubWorkflow);
searchInput.addEventListener("input", renderFeed);

addSourceBtn.addEventListener("click", () => {
  renderCustomSourcesList();
  addSourceDialog.showModal();
});

document.getElementById("closeAddSourceBtn").addEventListener("click", () => addSourceDialog.close());

addSourceForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const rawUrl = document.getElementById("customSourceUrl").value.trim();
  if (!rawUrl) return;

  let derivedName = document.getElementById("customSourceName").value.trim();
  if (!derivedName) {
    try {
      derivedName = new URL(rawUrl).hostname.replace(/^www\./, "");
    } catch (_) {
      derivedName = "Custom Feed";
    }
  }

  const newSource = {
    id: "custom-" + Date.now(),
    name: derivedName,
    url: rawUrl,
    category: document.getElementById("customSourceCategory").value || "Mechanical & Robotics",
    region: document.getElementById("customSourceRegion").value || "Global",
    type: "rss",
    browser_fetchable: true,
    isCustom: true,
  };

  const existing = getCustomSources();
  existing.unshift(newSource);
  saveCustomSources(existing);

  document.getElementById("customSourceUrl").value = "";
  document.getElementById("customSourceName").value = "";
  renderCustomSourcesList();
  addSourceDialog.close();

  await fetchLiveFeeds([newSource]);
});

settingsBtn.addEventListener("click", () => {
  const cfg = JSON.parse(localStorage.getItem(GH_CFG_KEY) || "{}");
  document.getElementById("ghOwner").value = cfg.owner || "";
  document.getElementById("ghRepo").value = cfg.repo || "";
  document.getElementById("ghToken").value = cfg.token || "";
  settingsDialog.showModal();
});

document.getElementById("saveSettingsBtn").addEventListener("click", () => {
  const cfg = {
    owner: document.getElementById("ghOwner").value.trim(),
    repo: document.getElementById("ghRepo").value.trim(),
    token: document.getElementById("ghToken").value.trim(),
  };
  localStorage.setItem(GH_CFG_KEY, JSON.stringify(cfg));
  settingsDialog.close();
  setStatus("Saved GitHub workflow trigger settings on this device.");
});

document.getElementById("closeSettingsBtn").addEventListener("click", () => settingsDialog.close());

init();
