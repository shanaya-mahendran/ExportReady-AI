import type { Metadata } from "next";
import LandingPage from "./components/landing-page";

export const metadata: Metadata = {
  title: "ExportReady AI | Internal document-readiness check for export packs",
  description:
    "ExportReady AI checks your invoice, packing list and bill of lading side by side, flags mismatches with evidence, and drafts the clarification email. Built for small exporters.",
  openGraph: {
    title: "ExportReady AI",
    description:
      "Internal document-readiness check for export packs. AI reads and explains. Code compares. People decide.",
    type: "website",
  },
};

export default function RootPage() {
  return <LandingPage />;
}
