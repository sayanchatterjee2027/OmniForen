# DeepSentry

AI-assisted media forensics application for analysing images, videos, and audio for potential deepfake manipulation.

## Tech stack
- React 19 and TypeScript
- TanStack Start and TanStack Router
- Vite and Tailwind CSS
- Optional custom detection backend
- OpenAI-compatible AI API for built-in analysis fallback

## Getting started
Install dependencies with `bun install`.

Configure the built-in AI fallback in `.env`:
```env
AI_API_KEY=your_api_key
AI_BASE_URL=https://api.openai.com/v1
AI_MODEL=gpt-4o-mini
AI_AUDIO_MODEL=gpt-4o-audio-preview
```

Or configure your own detection backend:
```env
CUSTOM_BACKEND_URL=https://your-backend.example/analyze
CUSTOM_BACKEND_API_KEY=your_optional_backend_key
```

Run locally with `bun run dev`; create a production build with `bun run build`.

## Deployment
Deploy the production build to a hosting provider of your choice and configure the required environment variables in its project settings.
