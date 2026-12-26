import type { Metadata } from "next";
import { VS_PAGES } from "@/features/marketing/vs/data";
import { VsPage } from "@/features/marketing/vs/VsPage";
import { SITE_INDEXABLE } from "@/lib/flags";

const page = VS_PAGES["reportei"];

export const metadata: Metadata = {
  title: { absolute: `${page.metaTitle} · VYZ` },
  description: page.metaDescription,
  alternates: { canonical: "/vs/reportei" },
  openGraph: { title: page.metaTitle, description: page.metaDescription, siteName: "VYZ · Vyzualize", locale: "pt_BR", type: "website", url: "/vs/reportei" },
  ...(SITE_INDEXABLE ? { robots: { index: true, follow: true } } : {}),
};

export default function Page() {
  return <VsPage page={page} />;
}
