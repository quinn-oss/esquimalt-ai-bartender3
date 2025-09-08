headers: {
  'Authorization': `Bearer ${OPENAI_API_KEY}`,
  'Content-Type': 'application/json',
  ...(process.env.OPENAI_PROJECT ? { 'OpenAI-Project': process.env.OPENAI_PROJECT } : {})
},
// api/chat.js — Vercel serverless (root /api), ESM, Node 18+
// Explicit JSON-body parsing + CORS + Difford's Guide links

import fs from 'fs';
import path from 'path';

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;

const recipesPath = path.join(process.cwd(), 'backend', 'recipes.json');
const promptPath  = path.join(process.cwd(), 'backend', 'prompt.md');

const recipes = JSON.parse(fs.readFileSync(recipesPath, 'utf8'));
const systemPrompt = fs.readFileSync(promptPath, 'utf8');

function scoreRecipes(query, options = {}) {
  const q = (query || '').toLowerCase();
  const terms = q.split(/[^a-z0-9+]+/).filter(Boolean);

  return recipes.map(r => {
    const hay = [
      r.name,
      ...(r.ingredients || []).map(i => i.item),
      ...(r.tags || []),
      ...(r.products || []),
      (r.notes || '')
    ].join(' ').toLowerCase();

    let score = 0;
    for (const t of terms) if (hay.includes(t)) score += 2;

    if (options.page_context) {
      const ctx = String(options.page_context || '').toLowerCase();
      if (hay.includes(ctx)) score += 3;
    }
    if (options.include_products && options.include_products.length) {
      const prod = (r.products || []).map(p => p.toLowerCase());
      const hit = options.include_products.some(p => prod.includes(String(p).toLowerCase()));
      if (!hit) score -= 5;
    }
    if (!terms.length) {
      if (r.difficulty === 'easy') score += 1;
      if (r.strength === 'low' || r.strength === 'medium') score += 1;
    }
    return { recipe: r, score };
  }).sort((a,b) => b.score - a.score);
}

function diffordsLinks(message, candidates=[]) {
  const base = "https://www.diffordsguide.com/search";
  const qs = (q) => `${base}?s=${encodeURIComponent(q)}`;
  const terms = [];
  if (message) terms.push(message);
  candidates.slice(0,2).forEach(({recipe}) => {
    if (recipe?.name) terms.push(recipe.name);
    (recipe?.tags || []).slice(0,3).forEach(t => terms.push(t));
  });
  const unique = Array.from(new Set(terms)).filter(Boolean).slice(0,2);
  return unique.map(q => ({ title: `Search Difford’s Guide for “${q}”`, url: qs(q) }));
}

function formatSnippets(topK) {
  return topK.map(({recipe}) => ({
    id: recipe.id,
    name: recipe.name,
    products: recipe.products,
    ingredients: recipe.ingredients,
    methods: recipe.methods,
    glassware: recipe.glassware,
    garnish: recipe.garnish,
    tags: recipe.tags,
    strength: recipe.strength,
    url: recipe.url,
    notes: recipe.notes
  }));
}

// Helper: read JSON body
async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8') || '{}';
  try {
    return JSON.parse(raw);
  } catch (e) {
    throw new Error(`Invalid JSON body: ${raw.slice(0,120)}...`);
  }
}

export default async function handler(req, res) {
  // CORS
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") return res.status(200).end();

  try {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });
    if (!OPENAI_API_KEY) return res.status(500).json({ error: 'Missing OPENAI_API_KEY on server' });

    const body = await readJsonBody(req);
    const { message, page_context, include_products, links, include_external } = body || {};
    if (!message || typeof message !== 'string') {
      return res.status(400).json({ error: 'Missing "message" string', detail: body });
    }

    const ranked = scoreRecipes(message, { page_context, include_products });
    const top = ranked.slice(0, 5);
    const snippets = formatSnippets(top);

    const external = { search_links: [] };
    if (include_external) external.search_links = diffordsLinks(message, top);

    const context = JSON.stringify({ snippets, links: links || {}, external });

    const completion = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${OPENAI_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: `User message: ${message}\n\nContext:\n${context}` }
        ],
        temperature: 0.7
      })
    });

    if (!completion.ok) {
      const text = await completion.text();
      return res.status(500).json({ error: 'OpenAI API error', detail: text });
    }
    const data = await completion.json();
    const answer = data.choices?.[0]?.message?.content ?? "Sorry, I couldn't generate a reply.";

    return res.status(200).json({ answer, candidates: snippets, external });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error', detail: String(err) });
  }
}
