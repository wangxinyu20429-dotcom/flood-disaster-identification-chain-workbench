import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "识链 · 洪涝灾害链研究工作台",
  description: "从原始证据到条件知识，再到洪涝案例的链路识别。个人研究工作台。",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="antialiased">{children}</body>
    </html>
  );
}
