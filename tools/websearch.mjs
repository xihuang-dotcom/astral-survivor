import { writeFileSync } from "node:fs";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

async function fetchText(url, timeoutMs = 12000) {
  const c = new AbortController();
  const to = setTimeout(() => c.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: c.signal, headers: { "User-Agent": UA } });
    return { status: r.status, text: await r.text() };
  } finally {
    clearTimeout(to);
  }
}

function stripTags(s) {
  return s
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function parseBing(html) {
  const out = [];
  const re = /<li class="b_algo"[\s\S]*?<h2[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/g;
  let m;
  while ((m = re.exec(html)) && out.length < 8) {
    const url = m[1].trim();
    if (!url.startsWith("http")) continue;
    out.push({
      title: stripTags(m[2]).slice(0, 120),
      url,
      snippet: stripTags(m[3]).slice(0, 300),
    });
  }
  return out;
}

function parseBaidu(html) {
  const out = [];
  const re = /<h3 class="t"[\s\S]*?<a[^>]*(?:href|data-landurl)="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  let m;
  while ((m = re.exec(html)) && out.length < 8) {
    out.push({
      title: stripTags(m[2]).slice(0, 120),
      url: m[1].trim().slice(0, 200),
      snippet: "",
    });
  }
  return out;
}

export async function webSearch(query, engine = "bing") {
  if (engine === "baidu") {
    const { status, text } = await fetchText(
      "https://www.baidu.com/s?wd=" + encodeURIComponent(query)
    );
    return { engine, status, results: parseBaidu(text) };
  }
  const { status, text } = await fetchText(
    "https://www.bing.com/search?q=" + encodeURIComponent(query)
  );
  return { engine, status, results: parseBing(text) };
}

const q = process.argv[2] || "DeepSeek Harness web_search";
const eng = process.argv[3] || "bing";
webSearch(q, eng)
  .then((r) => {
    console.log(JSON.stringify(r, null, 2));
    writeFileSync("tools/last_search.json", JSON.stringify({ q, ...r }, null, 2));
  })
  .catch((e) => {
    console.error("SEARCH-FAIL " + e.message);
    process.exit(1);
  });
