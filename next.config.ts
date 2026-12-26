import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // File yang dibaca lewat process.cwd() tidak terlacak otomatis saat deploy.
  outputFileTracingIncludes: {
    "/api/**": [
      "./node_modules/sculta-3d/wasm/sculta.wasm",
      "./public/seed/models/**",
    ],
  },
  async redirects() {
    // cf-visitor berisi skema yang dipakai pengunjung. x-forwarded-proto tidak
    // dipakai karena bisa bernilai http terus di belakang proxy.
    return [
      {
        source: "/:path*",
        has: [
          { type: "header", key: "cf-visitor", value: '.*"scheme":"http".*' },
          { type: "host", value: "(?<domain>.+)" },
        ],
        destination: "https://:domain/:path*",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=15552000" },
        ],
      },
    ];
  },
  serverExternalPackages: ["sculta-3d", "@gradio/client"],
};

export default nextConfig;
