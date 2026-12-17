import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // File yang dibaca lewat process.cwd() tidak terlacak otomatis saat deploy.
  outputFileTracingIncludes: {
    "/api/**": [
      "./node_modules/sculta-3d/wasm/sculta.wasm",
      "./public/seed/models/**",
    ],
  },
  serverExternalPackages: ["sculta-3d", "@gradio/client"],
};

export default nextConfig;
