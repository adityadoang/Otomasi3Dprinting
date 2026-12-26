import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

// Next.js menyisipkan skrip inline, jadi 'unsafe-inline' masih diperlukan.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  // Unggahan langsung ke Vercel Blob memakai kedua domain Vercel ini.
  `connect-src 'self' data: blob: https://vercel.com https://*.vercel-storage.com${isDev ? " ws:" : ""}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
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
      // Hasil model lama pernah disimpan di public/uploads tanpa pemeriksaan login.
      {
        source: "/uploads/:name",
        destination: "/api/files/:name",
        permanent: false,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=15552000" },
          { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
  serverExternalPackages: ["sculta-3d", "@gradio/client"],
};

export default nextConfig;
