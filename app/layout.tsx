import type { Metadata } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { AppShell } from "@/components/layout/AppShell";
import { getCurrentUser } from "@/lib/auth/current-user";
import { countPendingApprovals } from "@/lib/queries/seller";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
});

export const metadata: Metadata = {
  title: {
    default: "PrintFlow Agent",
    template: "%s | PrintFlow Agent",
  },
  description:
    "Pesan cetak 3D dari file STL atau OBJ. Agen AI menghitung harga tertingginya, penjual memeriksa sebelum tagihan dikirim.",
  openGraph: {
    title: "PrintFlow Agent",
    description:
      "Pesan cetak 3D dari file STL atau OBJ dengan harga yang tidak akan naik.",
    type: "website",
    locale: "id_ID",
    siteName: "PrintFlow Agent",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getCurrentUser().catch(() => null);
  const pendingApprovals =
    user?.role === "SELLER"
      ? await countPendingApprovals().catch(() => 0)
      : 0;

  return (
    <html lang="id">
      <body
        className={`${jakarta.variable} ${jetbrainsMono.variable} font-sans antialiased`}
      >
        <AppShell
          user={user ? { name: user.name, role: user.role } : null}
          pendingApprovals={pendingApprovals}
        >
          {children}
        </AppShell>
        <Toaster richColors position="top-right" />
      </body>
    </html>
  );
}
