// Words for times, durations, regions and the cities checks ran in. Times show in the viewer's own time zone.

const pad = (n) => String(n).padStart(2, "0");
const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** 10:04:12 */
export const clock = (t) => {
  if (!t) return "—";
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

/** Today 10:04 · Yesterday 21:15 · 3 Nov 14:02 */
export const when = (t) => {
  if (!t) return "—";
  const d = new Date(t);
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const diff = Math.round((day(new Date()) - day(d)) / 86_400_000);
  if (diff === 0) return `Today ${hm}`;
  if (diff === 1) return `Yesterday ${hm}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : ""} ${hm}`;
};

/** 58 s · 6 min · 1 h 20 min · 3 days */
export const dur = (ms) => {
  if (ms == null || Number.isNaN(ms)) return "—";
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h${m % 60 ? ` ${m % 60} min` : ""}`;
  return `${Math.round(h / 24)} days`;
};

export const since = (t) => (t ? dur(Date.now() - new Date(t).getTime()) : "—");
export const ago = (t) => (t ? `${since(t)} ago` : "never");
export const num = (n) => (n == null ? "—" : Number(n).toLocaleString("en-US"));
export const ms = (n) => (n == null ? "—" : `${num(n)} ms`);
export const pct = (n) => (n == null ? "—" : `${Number(n).toFixed(2)}%`);
export const every = (s) => (s < 60 ? `${s} s` : s < 3600 ? `${s / 60} min` : `${s / 3600} h`);

/** Beacon checks from regions (Cloudflare places each checker somewhere inside one); results say the city. */
export const REGION = {
  AFR: "Africa",
  WEUR: "Western Europe",
  EEUR: "Eastern Europe",
  ENAM: "Eastern North America",
  WNAM: "Western North America",
  SAM: "South America",
  APAC: "Asia Pacific",
  OC: "Oceania",
  ME: "Middle East",
  LOCAL: "Beacon's server",
};
export const regionName = (r) => REGION[r] ?? r;

// Cloudflare data centres by airport code: city, latitude, longitude
const COLO = {
  CDG: ["Paris", 49, 2.5], LHR: ["London", 51.5, -0.5], FRA: ["Frankfurt", 50, 8.7], AMS: ["Amsterdam", 52.3, 4.8], MAD: ["Madrid", 40.5, -3.6],
  MXP: ["Milan", 45.6, 8.7], ARN: ["Stockholm", 59.6, 17.9], WAW: ["Warsaw", 52.2, 21], VIE: ["Vienna", 48.1, 16.6], DUB: ["Dublin", 53.4, -6.3],
  ATL: ["Atlanta", 33.6, -84.4], IAD: ["Ashburn", 39, -77.5], EWR: ["Newark", 40.7, -74.2], ORD: ["Chicago", 42, -87.9], MIA: ["Miami", 25.8, -80.3],
  DFW: ["Dallas", 32.9, -97], YYZ: ["Toronto", 43.7, -79.6], LAX: ["Los Angeles", 33.9, -118.4], SJC: ["San Jose", 37.4, -121.9], SEA: ["Seattle", 47.4, -122.3],
  DEN: ["Denver", 39.9, -104.7], GRU: ["São Paulo", -23.4, -46.5], EZE: ["Buenos Aires", -34.8, -58.5], SCL: ["Santiago", -33.4, -70.8], BOG: ["Bogotá", 4.7, -74.1],
  SIN: ["Singapore", 1.4, 104], NRT: ["Tokyo", 35.8, 140.4], HKG: ["Hong Kong", 22.3, 113.9], ICN: ["Seoul", 37.5, 126.4], BOM: ["Mumbai", 19.1, 72.9],
  DEL: ["Delhi", 28.6, 77.1], SYD: ["Sydney", -33.9, 151.2], MEL: ["Melbourne", -37.7, 144.8], AKL: ["Auckland", -37, 174.8], DXB: ["Dubai", 25.3, 55.4],
  JNB: ["Johannesburg", -26.1, 28.2], LOS: ["Lagos", 6.6, 3.3], NBO: ["Nairobi", -1.3, 36.9], CAI: ["Cairo", 30.1, 31.4], ACC: ["Accra", 5.6, -0.2],
};
const CENTRE = { AFR: [5, 20], WEUR: [48, 3], EEUR: [52, 25], ENAM: [38, -78], WNAM: [38, -120], SAM: [-20, -55], APAC: [15, 110], OC: [-30, 145], ME: [27, 48], LOCAL: [50, 0] };

/** "Paris" for CDG; the code itself when we don't know the city. */
export const city = (colo) => (colo ? COLO[colo]?.[0] ?? colo : null);
/** "Africa · ran in Paris" — the region asked for, and where it really ran. */
export const where = (region, colo) => (colo ? `${regionName(region)} · in ${city(colo)}` : regionName(region));

/** A place on the small map (0–100 across, 0–100 down): the real city when known, else the region's middle. */
export function place(region, colo) {
  const [lat, lon] = (colo && COLO[colo] ? COLO[colo].slice(1) : CENTRE[region]) ?? [0, 0];
  return { x: ((lon + 180) / 360) * 100, y: ((75 - lat) / 130) * 100 };
}

/** The latest result per region, from newest-first results. */
export function latestByRegion(results = []) {
  const out = new Map();
  for (const r of results) if (!out.has(r.region)) out.set(r.region, r);
  return [...out.values()];
}
