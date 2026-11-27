# Circuit Breaker Simulator

Educational web app for the System Design unit **Production Hardening Proof Slice and Review**. Students simulate an AI provider failure and observe circuit breaker behaviour through live metrics and structured event logs.

## Local development

```bash
npm install
npm run dev
```

## Production build

```bash
npm run build
npm run preview
```

## Deploy to Vercel

1. Push this project to a Git repository (GitHub, GitLab, or Bitbucket).
2. Go to [vercel.com/new](https://vercel.com/new) and import the repository.
3. Framework preset: **Vite** (build command `npm run build`, output `dist`).
4. Click **Deploy**. No environment variables are required.

Or from the CLI:

```bash
npm i -g vercel
vercel
```

The app is iframe-embeddable (`frame-ancestors *` is set in `vercel.json`).
