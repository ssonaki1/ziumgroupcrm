// Zium Property Analyzer — AI Redesign serverless proxy (Netlify Function).
// Turns a room photo + style/prompt into a restyled photorealistic image using Google Gemini's
// image model. The API key lives HERE (server-side env var), never in the app.
//
// DEPLOY (one time):
//   1) Get a Google AI Studio API key: https://aistudio.google.com/apikey
//   2) In Netlify: Site settings → Environment variables → add  GEMINI_API_KEY = <your key>
//   3) Put this file at  netlify/functions/redesign.js  in your site repo, deploy.
//   4) In Zium Property Analyzer → 🎨 AI Redesign → ⚙ AI setup, paste:
//        https://<your-site>.netlify.app/.netlify/functions/redesign
//
// The app POSTs {image:dataURL, style, room, prompt}; this returns {image:dataURL}.
// Model note: "gemini-2.5-flash-image" (image-capable). Swap MODEL if Google renames it.

const MODEL = "gemini-2.5-flash-image";

exports.handler = async (event) => {
  const CORS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json"
  };
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers: CORS, body: "" };
  if (event.httpMethod !== "POST") return { statusCode: 405, headers: CORS, body: JSON.stringify({ error: "POST only" }) };

  const key = process.env.GEMINI_API_KEY;
  if (!key) return { statusCode: 500, headers: CORS, body: JSON.stringify({ error: "GEMINI_API_KEY not set on the server" }) };

  let body;
  try { body = JSON.parse(event.body || "{}"); } catch { return { statusCode: 400, headers: CORS, body: JSON.stringify({ error: "bad JSON" }) }; }

  const dataUrl = body.image || "";
  const m = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (!m) return { statusCode: 400, headers: CORS, body: JSON.stringify({ error: "image must be a data:...;base64 URL" }) };
  const mimeType = m[1], base64 = m[2];

  const prompt = body.prompt ||
    ("Redesign this " + (body.room || "room") + " in a " + (body.style || "modern") +
     " style. Keep the room's layout, windows, doors and architecture unchanged; restyle the " +
     "furniture, wall color, decor, lighting and finishes. Photorealistic, natural lighting, real-estate quality.");

  const url = "https://generativelanguage.googleapis.com/v1beta/models/" + MODEL + ":generateContent?key=" + key;
  const payload = {
    contents: [{ parts: [ { inline_data: { mime_type: mimeType, data: base64 } }, { text: prompt } ] }],
    generationConfig: { responseModalities: ["IMAGE"] }
  };

  try {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const j = await r.json();
    if (!r.ok) return { statusCode: 502, headers: CORS, body: JSON.stringify({ error: "Gemini " + r.status, detail: j }) };
    const parts = (((j.candidates || [])[0] || {}).content || {}).parts || [];
    const imgPart = parts.find(p => p.inline_data || p.inlineData);
    const inline = imgPart && (imgPart.inline_data || imgPart.inlineData);
    if (!inline || !inline.data) return { statusCode: 502, headers: CORS, body: JSON.stringify({ error: "no image returned", detail: j }) };
    const outMime = inline.mime_type || inline.mimeType || "image/png";
    return { statusCode: 200, headers: CORS, body: JSON.stringify({ image: "data:" + outMime + ";base64," + inline.data }) };
  } catch (e) {
    return { statusCode: 500, headers: CORS, body: JSON.stringify({ error: String(e && e.message || e) }) };
  }
};