import type { Metadata } from "next";
import { VS_PAGES } from "@/features/marketing/vs/data";
import { VsPage } from "@/features/marketing/vs/VsPage";
import { SITE_INDEXABLE } from "@/lib/flags";

const page = VS_PAGES["looker-studio"];

export const metadata: Metadata = {
  title: { absolute: `${page.metaTitle} · VYZ` },
  description: page.metaDescription,
  alternates: { canonical: "/vs/looker-studio" },
  openGraph: { title: page.metaTitle, description: page.metaDescription, siteName: "VYZ · Vyzualize", locale: "pt_BR", type: "website", url: "/vs/looker-studio" },
  ...(SITE_INDEXABLE ? { robots: { index: true, follow: true } } : {}),
};

export default function Page() {
  return <VsPage page={page} />;
}
