import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import tsconfigPaths from "vite-tsconfig-paths";
import { quickOrderApi } from "./server/vite-plugin";

// Site = SPA estática (dist/client). A API, o banco e a impressão rodam no
// servidor Node (server/), que no `npm run dev` é montado dentro do Vite.
export default defineConfig({
  plugins: [
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    tsconfigPaths(),
    quickOrderApi(),
  ],
  server: { host: true, port: 5173 },
  build: { outDir: "dist/client", emptyOutDir: true, chunkSizeWarningLimit: 900 },
});
