// /api/chat.js — Vercel serverless (Node 18+, ESM)
// CORS + explicit JSON parsing + Difford's Guide links + Project routing header

import fs from 'fs';
import path from 'path';

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const OPENAI_PROJECT = process.env.OPENAI_PROJECT || "";   // e.g., "proj_abc123"
const OPENAI_MODEL   = process.env.OPENAI_MODEL || "gpt-4o-mini"; // change via env if desired

// Resolve data files
const recipesPath = path.join(process.cwd(), 'backend', 'recipes.json');
const promptPath  = path.join(process.cwd(), 'backend', 'prompt.md');

// Load once at cold start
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
