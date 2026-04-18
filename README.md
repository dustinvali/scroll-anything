# Scroll Anything

A minimal Next.js app for categorizing any line-separated list of things.

## Run

```bash
npm install
npm run dev
```

The app stores sessions, items, tags, and subcategory runs in SQLite at
`data/scroll-anything.sqlite` by default.

## OpenRouter

Copy `.env.example` to `.env.local` and set `OPENROUTER_API_KEY`.

```bash
OPENROUTER_API_KEY=...
OPENROUTER_CLASSIFIER_MODEL=openai/gpt-oss-120b:free
OPENROUTER_EMBED_MODEL=nvidia/llama-nemotron-embed-vl-1b-v2:free
```

Suggestions use OpenRouter chat completions. Subcategorization uses OpenRouter
embeddings and clusters items by cosine similarity using the selected threshold.
