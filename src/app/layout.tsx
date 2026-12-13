import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Vectrix OS — Autonomous RevOps Governance",
  description: "Reason → Connect → Act → Prove",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
