import { jsonLd, shortText } from "../lib/seo";
import { isPublicHost } from "../lib/site";

const results: { name: string; pass: boolean; note?: string }[] = [];
function t(name: string, fn: () => void) {
  try { fn(); results.push({ name, pass: true }); }
  catch (e) { results.push({ name, pass: false, note: String((e as Error).message) }); }
}
function eq(a: unknown, b: unknown, msg = "") {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`);
}

t("structured data can never close its script tag", () => {
  const s = jsonLd({ body: "</script><script>alert(1)</script>", n: 1 });
  eq(s.includes("<"), false);
  eq(JSON.parse(s).body, "</script><script>alert(1)</script>"); // still the same text for readers
});
t("only the real shop address counts as public (www or not, with or without port)", () => {
  eq(isPublicHost("www.nayabseeds.com"), true);
  eq(isPublicHost("nayabseeds.com"), true);
  eq(isPublicHost("WWW.NayabSeeds.com"), true);
  eq(isPublicHost("nayab-seeds.nayabseeds.workers.dev"), false);
  eq(isPublicHost("localhost:8799"), false);
  eq(isPublicHost("evil-nayabseeds.com"), false);
  eq(isPublicHost("nayabseeds.com.evil.test"), false);
  eq(isPublicHost(null), false);
  eq(isPublicHost(""), false);
});
t("short descriptions: empty -> nothing, long -> cut at a word with an ellipsis", () => {
  eq(shortText(null), undefined);
  eq(shortText("   \n  "), undefined);
  eq(shortText("A  short   one"), "A short one");
  const long = "word ".repeat(100);
  const s = shortText(long)!;
  eq(s.length <= 155, true);
  eq(s.endsWith("…"), true);
  eq(s.includes("wor…"), false);
});

const pass = results.filter((r) => r.pass).length;
for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.name}${r.note ? "\n      -> " + r.note : ""}`);
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
