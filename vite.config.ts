import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";
export default defineConfig({
  plugins: [
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "Passalong",
        short_name: "Passalong",
        start_url: "/",
        display: "standalone",
        background_color: "#0c0c0c",
        theme_color: "#0c0c0c",
        icons: [192, 512].map((n) => ({
          src: `/piece-${n}.png`,
          sizes: `${n}x${n}`,
          type: "image/png",
        })),
      },
      workbox: {
        globPatterns: ["**/*.{html,js,css,jpg,png,webmanifest}"],
        navigateFallback: "index.html",
      },
    }),
  ],
  test: { include: ["src/**/*.test.ts"] },
});
