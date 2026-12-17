import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "KingFazl | پنل ارتباطات",
  description: "پنل مدیریت پیام‌های مجاز تلگرام",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fa" dir="rtl">
      <body>{children}</body>
    </html>
  );
}