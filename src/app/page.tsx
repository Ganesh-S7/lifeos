import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { LandingPage } from "@/features/landing/components/landing-page";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

const title = "LifeOS — Your life, in one place.";
const description = "Manage your finances, track your health, advance your career, and build better habits — all from one personal workspace.";
const image = { url: "/landing/lifeos-og.png", width: 1200, height: 630, alt: "LifeOS — Your life, in one place." };

export const metadata: Metadata = {
  title,
  description,
  robots: { index: true, follow: true },
  openGraph: { title, description, type: "website", siteName: "LifeOS", images: [image] },
  twitter: { card: "summary_large_image", title, description, images: [image] },
};

export default async function HomePage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (session) redirect("/dashboard");
  return <LandingPage />;
}
