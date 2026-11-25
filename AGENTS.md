# DeepSentry project guidance

- Keep server-only code in files ending in `.server.ts` or `.functions.ts`.
- Never expose API keys or secrets in browser code.
- Configure external services through environment variables.
- Preserve the TanStack Start, React, TypeScript, and Tailwind architecture.
- Run tests and a production build after changes.
