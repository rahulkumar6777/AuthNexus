import react from "@vitejs/plugin-react";
import { cwd } from "node:process";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
    const { IDENTRA_API_TARGET = "http://127.0.0.1:4000" } = loadEnv(mode, cwd(), "IDENTRA_");
    const proxy = { "/api/v1": { target: IDENTRA_API_TARGET } };

    return {
        plugins: [react(), tailwindcss()],
        server: { proxy },
        preview: { proxy }
    };
});
