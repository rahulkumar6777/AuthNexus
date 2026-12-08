import react from "@vitejs/plugin-react";
import { cwd } from "node:process";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
    const { IDENTRA_API_TARGET = "http://127.0.0.1:4000" } = loadEnv(mode, cwd(), "IDENTRA_");
    const proxy = Object.fromEntries([
        "/api/v1", "/oauth", "/.well-known", "^/oidc/interaction/[^/]+/(?:details|submit|logo)$"
    ].map(path => [path, { target: IDENTRA_API_TARGET }]));

    return {
        plugins: [react(), tailwindcss()],
        server: { proxy },
        preview: { proxy }
    };
});
