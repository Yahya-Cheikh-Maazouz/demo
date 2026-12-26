import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allow an isolated production build without clearing the running dev server's `.next` cache.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  cacheComponents: true,
  partialPrefetching: true,
  // Keeps screenshots clean; errors still show in the console and the overlay.
  devIndicators: false,
  experimental: {
    // Student documents go up to 10 Mo; leave room for the multipart overhead.
    serverActions: { bodySizeLimit: "11mb" },
    // proxy.ts runs on those routes and buffers request bodies (10 MB by default).
    proxyClientMaxBodySize: "11mb",
  },
  // The former « Pédagogie » screen: its content is in the « Livret » of each student.
  redirects: async () => [{ source: "/gestion/pedagogie", destination: "/gestion/eleves", permanent: false }],
  turbopack: {
    root: process.cwd(),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
