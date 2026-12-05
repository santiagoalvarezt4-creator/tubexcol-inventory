import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Tubexcol — Inventarios y Kardex",
  description:
    "Sistema empresarial de gestión de inventarios, bodegas y Kardex para Tubexcol.",
};

export default function RootLayout({
  children,
}: LayoutProps<"/">): React.ReactElement {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-slate-50 text-slate-900">
        {children}
        <Toaster theme="light" position="top-right" />
      </body>
    </html>
  );
}
