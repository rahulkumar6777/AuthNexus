import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
    server: {
        host: "localhost",
        port: 4200,
        strictPort: true,
        fs: { allow: [fileURLToPath(new URL("..", import.meta.url)), fileURLToPath(new URL("../../frontend/public", import.meta.url))] },
        headers: { "Referrer-Policy": "no-referrer", "Cross-Origin-Opener-Policy": "same-origin-allow-popups" }
    }
});
