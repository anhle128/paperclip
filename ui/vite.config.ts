import path from "path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:3200",
        ws: true,
        configure: (proxy) => {
          // Suppress noisy WS proxy errors when backend is down or restarting
          proxy.on("error", (err, _req, res) => {
            if ("code" in err && (err as NodeJS.ErrnoException).code === "ECONNRESET") return;
            if (err.message === "socket hang up") return;
            console.warn("[vite proxy]", err.message);
            if (res && "writeHead" in res && !res.headersSent) {
              (res as import("http").ServerResponse).writeHead(502, { "Content-Type": "text/plain" });
              (res as import("http").ServerResponse).end("Backend unavailable");
            }
          });
        },
      },
    },
  },
});
