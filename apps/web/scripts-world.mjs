// Makes src/world.json once: a dotted world map (land only) and where each city and region sits on it.
// Run: node scripts-world.mjs   (dotted-map is a build-time tool; the app ships only the numbers)
import { writeFileSync } from "node:fs";
import DottedMap from "dotted-map";

const map = new DottedMap({ height: 58, grid: "diagonal" });
const PLACES = {
  CDG: [49, 2.5], LHR: [51.5, -0.5], FRA: [50, 8.7], AMS: [52.3, 4.8], MAD: [40.5, -3.6], MXP: [45.6, 8.7], ARN: [59.6, 17.9], WAW: [52.2, 21], VIE: [48.1, 16.6], DUB: [53.4, -6.3],
  ATL: [33.6, -84.4], IAD: [39, -77.5], EWR: [40.7, -74.2], ORD: [42, -87.9], MIA: [25.8, -80.3], DFW: [32.9, -97], YYZ: [43.7, -79.6], LAX: [33.9, -118.4], SJC: [37.4, -121.9], SEA: [47.4, -122.3], DEN: [39.9, -104.7],
  GRU: [-23.4, -46.5], EZE: [-34.8, -58.5], SCL: [-33.4, -70.8], BOG: [4.7, -74.1], SIN: [1.4, 104], NRT: [35.8, 140.4], HKG: [22.3, 113.9], ICN: [37.5, 126.4], BOM: [19.1, 72.9], DEL: [28.6, 77.1],
  SYD: [-33.9, 151.2], MEL: [-37.7, 144.8], AKL: [-37, 174.8], DXB: [25.3, 55.4], JNB: [-26.1, 28.2], LOS: [6.6, 3.3], NBO: [-1.3, 36.9], CAI: [30.1, 31.4], ACC: [5.6, -0.2],
  // the middle of each region, for a region whose city isn't known yet
  AFR: [5, 20], WEUR: [48, 3], EEUR: [52, 25], ENAM: [38, -78], WNAM: [38, -120], SAM: [-20, -55], APAC: [15, 110], OC: [-30, 145], ME: [27, 48], LOCAL: [50, 0],
};
const pins = Object.fromEntries(Object.entries(PLACES).map(([k, [lat, lng]]) => { const p = map.getPin({ lat, lng }); return [k, [+p.x.toFixed(2), +p.y.toFixed(2)]]; }));
const dots = map.getPoints().map((p) => [+p.x.toFixed(2), +p.y.toFixed(2)]);
const { width, height } = map.image;
writeFileSync(new URL("./src/world.json", import.meta.url), JSON.stringify({ width, height, dots, pins }));
console.log(`world.json: ${dots.length} dots, ${width}×${height}, ${Object.keys(pins).length} places`);
