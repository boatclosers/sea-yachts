// Tells Bing and the other IndexNow search engines about every page in our sitemap.
// Runs weekly (see vercel.json). Safe for anyone to open: it only ever sends our own pages.
// The key is public by design. The search engine reads it at /KEY.txt to confirm the site is ours.
const KEY = "30eb99822d0209fac259aad941f238b5";
const HOST = "seayachts.net";

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "public, s-maxage=600");   // at most one send every 10 minutes
  try {
    const xml = await (await fetch(`https://${HOST}/sitemap.xml`)).text();
    const urlList = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
    if (!urlList.length) throw new Error("The sitemap is empty");
    const r = await fetch("https://api.indexnow.org/indexnow", { method: "POST", headers: { "Content-Type": "application/json; charset=utf-8" }, body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList }) });
    res.status(r.ok ? 200 : 502).json({ sent: urlList.length, status: r.status });
  } catch (e) { res.status(500).json({ error: String(e.message || e) }); }
};
