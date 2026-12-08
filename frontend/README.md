# Identra frontend

The React frontend includes signup, login, the Account Center and the Developer Console. Start the MongoDB replica set and backend first. The root README covers the database and SMTP configuration.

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

For deployment, serve the built files over HTTPS, return `index.html` for client-side routes including `/console/*` and `/invitation`, and forward `/api/v1/*` to the backend on the same origin. Keep backend secrets in the backend environment. The preview server is for local checks.

Signup state and invitation credentials live in memory. Refreshing a protected signup step starts a new flow. After refreshing an invitation journey, use the latest link from the invitation email. Open `/console` from the Account Center to create or select a workspace.
