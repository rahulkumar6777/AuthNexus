# Identra frontend

The React frontend implements the current Identra signup API. Start the MongoDB replica set and backend first. The root README covers the database and SMTP configuration.

```bash
cd frontend
npm ci
npm run dev
```

Open the local URL reported by Vite. To point the dev or preview proxy at a different backend, copy `env.example` to `.env.local` and set `IDENTRA_API_TARGET`. The default is `http://127.0.0.1:4000`. Set `VITE_TERMS_URL` and `VITE_PRIVACY_URL` to the public HTTPS policy documents before enabling public registration. The backend supplies policy version IDs, and the frontend submits those IDs with acceptance.

```bash
npm run lint
npm run build
npm run preview
```

For deployment, serve the built files over HTTPS, return `index.html` for client-side signup routes, and forward `/api/v1/*` to the backend on the same origin. Do not add backend secrets to `VITE_*` variables. The preview server is for local checks.

Signup state lives in memory. Refreshing or opening a protected step in a new tab starts a new flow. The theme preference is the sole browser storage entry.
