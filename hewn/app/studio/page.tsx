import type { Metadata } from "next";
import { Studio } from "@/components/Studio";

export const metadata: Metadata = {
  title: "Studio: turn a furniture photo into a build plan",
  description:
    "Upload a photo of any piece of furniture, or describe it in words, and get a structurally checked plan with a cut list, shopping list and step-by-step drawings. Change any plan with one sentence.",
  alternates: { canonical: "/studio" },
};

export default function StudioPage() {
  return <Studio />;
}
