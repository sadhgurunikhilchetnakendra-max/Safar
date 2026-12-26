export const config = { maxDuration: 60 };
const hits = new Map();

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const ip = req.headers['x-forwarded-for'] || 'x';
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter(t => now - t < 60000);
  if (recent.length >= 6) return res.status(429).json({ error: 'limit' });
  hits.set(ip, [...recent, now]);

  const b = req.body || {};
  const clean = v => String(v || '').replace(/[\n\r<>]/g, ' ').trim().slice(0, 80);
  const num = (v, min, max) => Math.min(max, Math.max(min, Number(v) || min));
  const from = clean(b.from), to = clean(b.to), date = clean(b.date);
  const people = num(b.people, 1, 20), days = num(b.days, 1, 14), budget = num(b.budget, 500, 500000);
  if (!from) return res.status(400).json({ error: 'from' });

  const task = to
    ? `Plan a trip to ${to}. Return {"title":str,"costs":{"travel":n,"stay":n,"food":n,"local":n,"tickets":n},"travel":[{"mode":str,"hours":str,"fare":n,"tip":str}] (2-3 realistic options: cheapest, fastest, best value),"days":[{"title":str,"plan":str}] (exactly ${days}),"steps":[str] (5 steps for a first-time traveller, from booking to arriving),"save":[str] (3 ways to cut cost),"safety":[str] (3 tips)}`
    : `Suggest 3 destinations that fit. Return {"ideas":[{"place":str,"why":str,"total":n}]}`;
  const prompt = `You help first-time Indian travellers. From: ${from}. Days: ${days}. People: ${people}. Budget per person: Rs ${budget} for the whole trip. Travel date: ${date || 'not given'}.
${task}
All money is approximate INR per person; travel cost covers the round trip; fare is one way; hours is one way. Never give departure times, train or bus numbers, or claim availability. Include travel time when judging what fits in the days. If the budget is too low, say so honestly through the numbers. Write all text values in ${b.lang === 'hi' ? 'simple Hindi (Devanagari)' : 'simple English'}. Short sentences. JSON only.`;

  try {
    const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json' } })
    });
    if (!r.ok) { console.error(r.status, await r.text()); return res.status(r.status).json({ error: r.status === 429 ? 'limit' : 'ai' }); }
    const data = await r.json();
    const text = data.candidates[0].content.parts.map(p => p.text || '').join('');
    res.status(200).json(JSON.parse(text));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'ai' });
  }
}
