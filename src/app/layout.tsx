import type { Metadata, Viewport } from "next";
import { VocabProvider } from "@/context/VocabContext";
import "./globals.css";

export const metadata: Metadata = {
  title: "墨词 AnkiVocab · AI 智能背单词",
  description:
    "仿照 Anki 间隔重复算法的 AI 背单词应用：粘贴自动去序号纠序、AI 生成音标/例句/翻译/同义词、浏览器语音朗读、Google 账号多端同步",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "墨词 Anki",
  },
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8fafc" },
    { media: "(prefers-color-scheme: dark)", color: "#020617" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body className="min-h-screen font-sans">
        <VocabProvider>{children}</VocabProvider>
      </body>
    </html>
  );
}
