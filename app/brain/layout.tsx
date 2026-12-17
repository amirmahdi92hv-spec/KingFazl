import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "KingFazl Brain",
  description: "Independent AI agent core for KingFazl"
};

export default function BrainLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
