// World 19, the Stream World, in real projects.
const B = (file, find, lines, says) => ({ project: "beacon", file: `apps/${file}`, find, lines, says });
const A = (file, find, lines, says) => ({ project: "ajo", file: `apps/api/src/${file}`, find, lines, says });
const K = (file, find, lines, says) => ({ project: "kyrier", file: `kyrier-auth-service/src/${file}`, find, lines, says });
const say = (project, says) => ({ project, says });

export default {
  part: "w19",
  intro: [say("anywhere", "A body doesn't arrive all at once: it comes in chunks over time, a stream. Reading it whole is easy and fine for small things; for anything from outside you don't control (an upload, a customer's site), you read it as it comes and stop when it's too much. Beacon reads strangers' answers all day, so this world protects it.")],
  checks: {
    "19.1": [B("api/src/net.ts", 'res.on("data", (c: Buffer) => {', 1, "On Node, an HTTP response is a Node stream: `data`, `end`, `error` events."), B("api/src/steps.ts", "export async function readLimited(res: Response, max = 65_536): Promise<string> {", 1, "On Workers (and in browsers), a body is a web `ReadableStream`, read with a reader. Two kinds, two ways of reading.")],
    "19.2": [B("api/src/steps.ts", 'if (!res.body) return "";', 1, "Not every response has a body: a 204, a HEAD request or a redirect. Beacon checks before reading.")],
    "19.3": [B("api/src/worker.ts", "return new Response(x.body.slice(0), { status: x.status, headers: x.headers });", 1, "A stream has one reader. The shared status data is read once into bytes, then each reader gets a copy, not the stream (World 12, 12.11).")],
    "19.4": [B("api/src/net.ts", 'res.on("data", (c: Buffer) => {', 4, "Chunks are not lines or messages: one chunk may hold half a JSON object. Beacon collects all chunks first, then decodes and parses the whole.")],
    "19.5": [say("anywhere", "Node: `pipeline(source, transform, destination, cb)` closes every stream when any fails; `.pipe()` leaves the others open and leaks. None of the three projects pipes streams today; expect `pipeline` from `node:stream/promises` if Beacon ever writes uploads or exports to disk.")],
    "19.6": [B("api/src/steps.ts", "return new TextDecoder().decode(all);", 1, "Chunks are bytes. Beacon joins the bytes first and decodes them once: decoding each chunk alone can cut a character like `é` in half.")],
    "19.7": [say("anywhere", "Backpressure: when the reader is slower than the writer, the writer must wait (`write()` returns false; wait for `drain`). Readers that pull (`reader.read()`), as Beacon's do, get it for free: nothing arrives until asked.")],
    "19.8": [B("api/src/steps.ts", "export async function readLimited(res: Response, max = 65_536): Promise<string> {", 13, "**Fixed while joining this world (8 Nov 2026).** On Workers, Beacon read a checked site's whole answer, then kept the first 64 KB: a 2 GB answer would have been read in full. It now stops reading at 64 KB and hangs up (tested: an endless answer stops after 4 chunks). The checkers use the same function."), B("api/src/net.ts", "if (size < (init.maxBytes ?? 65_536)) chunks.push(c);", 1, "Beacon's Node path already counted bytes as they came."), K("middleware/size-limit.guard.ts", "A declared `Content-Length` is checked before a byte is read.", 4, "Kyrier limits what it RECEIVES: the declared length first, then counting a body that came without one, refused the moment it passes 100 KB.")],
    "19.9": [A("app.ts", "const DISPUTE_BODY_LIMIT = 512 * 1024;", 1, "Uploads get their own, larger limit: Ajo's dispute evidence may be 512 KB; everything else 64 KB."), say("beacon", "Beacon takes no uploads; expect Cloudflare R2 and a size limit if it ever does (World 6, 6.2).")],
    "19.10": [B("api/src/net.ts", 'res.on("error", reject);', 1, "Every stream gets an error listener: a connection that breaks mid-answer rejects the check with a reason instead of hanging or crashing.")],
    "19.11": [say("anywhere", "When the client hangs up mid-answer, a server writing a stream gets an error or `close`; stop the work. Beacon's answers are small and sent at once, so a hang-up only loses that one answer.")],
    "19.12": [B("api/src/net.ts", 'res.on("end", () => {', 1, "`end` means all data arrived; Beacon measures the download time and resolves only then. `close` may come without `end` if the connection broke.")],
    "19.13": [say("beacon", "Beacon sends no streaming responses. Expect one if the board ever pushes live updates (Server-Sent Events: a response that stays open and sends a line per update), which would replace polling (World 11, 11.4)."), say("kyrier", "Kyrier's Mail service has streaming work on its `lead/B-07-part2-streaming` branch; the auth service doesn't stream.")],
  },
};
