import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "AERONEX — Flight Operations & EFB", template: "%s · AERONEX" },
  description: "Professional flight operations and electronic flight bag for flight simulation (MSFS 2024).",
  applicationName: "AERONEX",
  appleWebApp: { capable: true, title: "AERONEX", statusBarStyle: "black-translucent" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#060b14", viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
