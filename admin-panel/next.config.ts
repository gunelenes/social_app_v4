import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Panel tamamen girişe bağlı ve dinamik; Cache Components kapalı tutuluyor.
  cacheComponents: false,
  serverExternalPackages: ["firebase-admin"],
  turbopack: {
    // Üst klasördeki mobil uygulamanın lockfile'ı yerine bu klasör kök kabul edilsin.
    root: __dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
