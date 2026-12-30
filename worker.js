/**
 * NBA Live 96 Roster Builder - Basketball-Reference data bridge
 * Deploy as a Cloudflare Worker. Public endpoint is limited to Basketball-Reference
 * NBA totals pages and season years; responses are cached at the edge.
 */
const BREF_HOST = "https://www.basketball-reference.com";
const ALLOWED_MIN_YEAR = 1947;
const ALLOWED_MAX_YEAR = 2035;
const CACHE_SECONDS = 6 * 60 * 60;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": `public, max-age=${CACHE_SECONDS}`
};

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8", ...extra }
  });
}

function decodeEntities(value) {
  return String(value || "")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}

function cellText(html) {
  return decodeEntities(String(html || "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")).trim();
}

function attrValue(attrs, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = attrs.match(new RegExp("\\b" + escaped + "\\s*=\\s*['\\\"]([^'\\\"]*)['\\\"]", "i"));
  return match ? decodeEntities(match[1]) : "";
}

function parseCells(rowHtml) {
  const cells = {};
  const cellRegex = /<(?:th|td)\b([^>]*)>([\s\S]*?)<\/(?:th|td)>/gi;
  let match;
  while ((match = cellRegex.exec(rowHtml))) {
    const stat = attrValue(match[1], "data-stat");
    if (!stat) continue;
    cells[stat] = cellText(match[2]);
    if (stat === "player") {
      const link = match[2].match(/<a\b[^>]*href=["']([^"']*\/players\/[^"']+)["']/i);
      if (link) cells.playerId = link[1].split("/").filter(Boolean).pop().replace(/\.html$/i, "");
    }
  }
  return cells;
}

function numericOrNull(value) {
  if (value == null || value === "" || value === "—" || value === "-" || value === "None") return null;
  const cleaned = String(value).replace(/,/g, "").trim();
  if (!/^\d+(?:\.\d+)?$/.test(cleaned)) return null;
  return String(Math.round(Number(cleaned)));
}

const STAT_KEYS = ["g", "gs", "mp", "fg", "fga", "fg3", "fg3a", "ft", "fta", "orb", "drb", "ast", "stl", "blk", "tov", "pf", "pts"];

function rowToPlayer(cells) {
  if (!cells.player || !cells.playerId || !cells.g) return null;
  const stats = {};
  for (const key of STAT_KEYS) stats[key] = numericOrNull(cells[key]);
  return {
    player: cells.player,
    playerId: cells.playerId,
    age: cells.age || "",
    team: cells.team_id || "",
    pos: cells.pos || "",
    stats
  };
}

function aggregateStints(rows) {
  const combined = { ...rows[0], team: rows.length > 1 ? "MULTI" : rows[0].team, stats: {} };
  for (const key of STAT_KEYS) {
    const values = rows.map(r => r.stats[key]).filter(v => v != null).map(Number);
    combined.stats[key] = values.length ? String(Math.round(values.reduce((a, b) => a + b, 0))) : null;
  }
  return combined;
}

function extractPlayers(html) {
  // Sports-Reference sometimes wraps large table markup in HTML comments.
  const source = String(html).replace(/<!--/g, "").replace(/-->/g, "");
  const tables = source.match(/<table\b[\s\S]*?<\/table>/gi) || [];
  const table = tables.find(t => /\bid=["']totals_stats["']/i.test(t));
  if (!table) throw new Error("Basketball-Reference totals table was not found. The site may have changed its markup or returned a block page.");

  const groups = new Map();
  const rowRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let match;
  while ((match = rowRegex.exec(table))) {
    const player = rowToPlayer(parseCells(match[1]));
    if (!player) continue;
    if (!groups.has(player.playerId)) groups.set(player.playerId, []);
    groups.get(player.playerId).push(player);
  }

  const players = [];
  for (const rows of groups.values()) {
    // Basketball-Reference provides a TOT row for players who appeared for multiple teams.
    const totalRow = rows.find(r => r.team === "TOT" || /^\d+TM$/.test(r.team));
    if (totalRow) players.push(totalRow);
    else if (rows.length > 1) players.push(aggregateStints(rows));
    else players.push(rows[0]);
  }
  players.sort((a, b) => a.player.localeCompare(b.player));
  return players;
}

async function handleRequest(request, env, ctx) {
  const url = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (request.method !== "GET") return json({ error: "Only GET requests are supported." }, 405);
  if (url.pathname === "/" || url.pathname === "/health") {
    return json({ service: "NBA Live 96 Basketball-Reference bridge", status: "ok", endpoint: "/api/players?season=2026" });
  }
  if (url.pathname !== "/api/players") return json({ error: "Not found." }, 404);

  const season = Number(url.searchParams.get("season"));
  if (!Number.isInteger(season) || season < ALLOWED_MIN_YEAR || season > ALLOWED_MAX_YEAR) {
    return json({ error: `Season must be an integer between ${ALLOWED_MIN_YEAR} and ${ALLOWED_MAX_YEAR}.` }, 400);
  }

  const cacheUrl = new URL(request.url);
  cacheUrl.searchParams.set("season", String(season));
  const cacheKey = new Request(cacheUrl.toString(), { method: "GET" });
  const cache = caches.default;
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  const sourceUrl = `${BREF_HOST}/leagues/NBA_${season}_totals.html`;
  let upstream;
  try {
    upstream = await fetch(sourceUrl, {
      headers: {
        "Accept": "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
        "User-Agent": "Mozilla/5.0 (compatible; NBA96RosterBuilder/1.0; +https://github.com/)"
      },
      cf: { cacheTtl: CACHE_SECONDS, cacheEverything: true }
    });
  } catch (error) {
    return json({ error: "Could not connect to Basketball-Reference: " + error.message }, 502);
  }
  if (!upstream.ok) {
    return json({ error: `Basketball-Reference returned HTTP ${upstream.status}. It may be rate-limiting or blocking the request.` }, 502);
  }

  const html = await upstream.text();
  if (/verify you are human|unusual traffic|access denied|temporarily blocked/i.test(html.slice(0, 20000))) {
    return json({ error: "Basketball-Reference returned an anti-bot or access-denied page. The importer cannot read this season until an alternate data-access route is configured." }, 502);
  }

  try {
    const players = extractPlayers(html);
    if (!players.length) return json({ error: "The totals table was found, but no player rows could be parsed." }, 502);
    const response = json({ source: sourceUrl, season, seasonLabel: `${season - 1}-${String(season).slice(-2)}`, fetchedAt: new Date().toISOString(), players });
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
    return response;
  } catch (error) {
    return json({ error: error.message }, 502);
  }
}

export default { fetch: handleRequest };
