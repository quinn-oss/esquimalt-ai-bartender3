# Esquimalt AI Bartender — Vercel Simple (Root /api)
This version avoids `vercel.json` & legacy runtime issues.

## Deploy (Drag & Drop to Vercel)
1) Create a new Vercel project → **Import** → drag this unzipped folder.
2) In **Settings → Environment Variables**, add `OPENAI_API_KEY`.
3) Deploy. Your endpoint will be `https://YOUR-PROJECT.vercel.app/api/chat`.

## Shopify
- Open `widget.html`, paste into **Custom Liquid**, and set:
  `const BACKEND_URL = "https://YOUR-PROJECT.vercel.app/api/chat";`

## Update recipes
- Edit `backend/recipes.json` and redeploy.

Troubleshooting:
- If you see ESM errors, ensure `package.json` contains `"type": "module"` (it does here).
- If you see CORS errors in the browser, CORS headers are already set in `api/chat.js`.
