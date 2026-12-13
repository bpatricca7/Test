import type { Metadata } from "next";
import { Workshop } from "@/components/Workshop";

export const metadata: Metadata = {
  title: "Your workshop",
  description: "Your Hewn credits, plans and recovery key.",
  robots: { index: false, follow: false },
};

export default function AccountPage() {
  return <Workshop />;
}
