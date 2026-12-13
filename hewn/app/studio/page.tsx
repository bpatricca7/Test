import type { Metadata } from "next";
import { Studio } from "@/components/Studio";

export const metadata: Metadata = {
  title: "Studio: turn a furniture photo into a build plan",
  description: "Upload a photo of any piece of furniture and get a structurally checked plan with a cut list, shopping list and step-by-step drawings.",
  alternates: { canonical: "/studio" },
};

export default function StudioPage() {
  return <Studio />;
}
