import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { AppShell } from "@/components/layout/AppShell";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
});

export const metadata: Metadata = {
  title: {
    default: "PrintFlow Agent | Asisten Pra-Produksi 3D Printing Custom",
    template: "%s | PrintFlow Agent",
  },
  description:
    "Aplikasi berbasis Agentic AI dengan Human-in-the-Loop untuk studio 3D printing custom: parsing STL/OBJ, cek stok filamen, cari slot mesin, kalkulasi HPP, dan draf quotation.",
  openGraph: {
    title: "PrintFlow Agent — Asisten Pra-Produksi 3D Printing Custom",
    description:
      "Agen AI otonom dengan kontrol persetujuan manusia untuk memproses pesanan 3D printing dari file mentah hingga quotation siap kirim.",
    type: "website",
    locale: "id_ID",
    siteName: "PrintFlow Agent",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body
        className={`${inter.variable} ${jetbrainsMono.variable} font-sans antialiased`}
      >
        <AppShell>{children}</AppShell>
        <Toaster richColors position="top-right" />
      </body>
    </html>
  );
}
