import netlify from "@netlify/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite-plus";

// https://vite.dev/config/
export default defineConfig({
  fmt: {},
  lint: {
    plugins: ["react", "typescript", "oxc"],
    rules: {
      "react/rules-of-hooks": "error",
    },
  },
  // Edge functions are not used; their local emulator needs a newer Deno than this machine has.
  plugins: [react(), tailwindcss(), netlify({ edgeFunctions: { enabled: false } })],
});
