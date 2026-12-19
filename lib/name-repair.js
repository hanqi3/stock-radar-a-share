// Snapshot feeds (Sina, Tencent, Eastmoney) shorten some names on ex-rights
// days: "XD贵州茅台" comes back as "XD贵州茅", new listings lose a character
// ("华润新能" for "华润新能源"). Those truncated names break search by full
// name, by full pinyin and by initials, so we restore them against an
// official reference (cninfo's A-share list) before the snapshot is written.
import { stripNamePrefix } from "./search.js";

export const CNINFO_STOCK_LIST_URL = "https://www.cninfo.com.cn/new/data/szse_stock.json";

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

function normalizeKey(value) {
  return String(value ?? "")
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\s+/g, "")
    .toLowerCase();
}

function splitName(name) {
  const full = String(name ?? "").trim();
  const bare = stripNamePrefix(full);
  const prefix = full.slice(0, full.length - bare.length);
  return { full, prefix, bare };
}

/**
 * Restore a single snapshot name using an official short name.
 * Keeps any trading decoration (XD/XR/DR/N/C/*ST/ST) the snapshot carries and
 * fixes layout differences (全角 Ａ, padded spaces) when the bare name matches.
 * Only accepts the official name when the snapshot name is a prefix of it,
 * so unrelated renames are left alone.
 */
export function repairStockName(name, officialName) {
  const source = splitName(name);
  const target = splitName(officialName);
  if (!source.bare || !target.bare) return source.full;

  const s = normalizeKey(source.bare);
  const r = normalizeKey(target.bare);
  if (!s || !r) return source.full;

  if (s === r || r.startsWith(s)) return source.prefix + target.bare;
  return source.full;
}

/**
 * Apply reference names to a whole snapshot.
 * `reference` is a Map(code -> official short name).
 * Returns the (shallow-copied) rows plus the list of changes.
 */
export function repairStockNames(stocks, reference) {
  const changes = [];
  const repaired = stocks.map((stock) => {
    const official = reference?.get?.(stock.code);
    if (!official) return stock;
    const next = repairStockName(stock.name, official);
    if (next === stock.name) return stock;
    changes.push({ code: stock.code, from: stock.name, to: next });
    return { ...stock, name: next };
  });
  return { stocks: repaired, changes };
}

/**
 * Fetch cninfo's full A-share list and return Map(code -> 官方简称).
 * Throws on network/JSON problems so the caller can fall back.
 */
export async function fetchReferenceNames(options = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 20000;
  const response = await fetchImpl(CNINFO_STOCK_LIST_URL, {
    headers: {
      "user-agent": BROWSER_UA,
      referer: "https://www.cninfo.com.cn/",
      accept: "application/json, text/plain, */*"
    },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!response.ok) throw new Error(`cninfo HTTP ${response.status}`);
  const payload = await response.json();
  const list = Array.isArray(payload?.stockList) ? payload.stockList : [];
  if (list.length < 4000) throw new Error(`cninfo returned only ${list.length} rows`);
  const map = new Map();
  for (const row of list) {
    const code = String(row?.code ?? "").trim();
    const name = String(row?.zwjc ?? "").trim();
    if (/^\d{6}$/.test(code) && name) map.set(code, name);
  }
  return map;
}

export function referenceFromStocks(stocks) {
  const map = new Map();
  for (const stock of stocks ?? []) {
    const code = String(stock?.code ?? "").trim();
    const name = stripNamePrefix(String(stock?.name ?? "").trim());
    if (code && name && !map.has(code)) map.set(code, name);
  }
  return map;
}
