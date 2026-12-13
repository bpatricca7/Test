import type { Metadata } from "next";
import { Legal } from "@/components/Legal";

export const metadata: Metadata = {
  title: "Privacy notice",
  description: "What Hewn stores, what it sends to other companies to make your plan, and how to delete it.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <Legal title="Privacy notice" updated="13 December 2026">
      <p>
        Hewn is built to need very little about you: there is no sign-up, no email address and no advertising or analytics tracking. This page says what is
        stored, where it goes and how to remove it.
      </p>

      <h2>What is stored</h2>
      <ul>
        <li>
          <strong>A workshop.</strong> A random identifier, your credit balance and a history of credits added and spent.
        </li>
        <li>
          <strong>Your plans.</strong> The photo you uploaded or the description you typed, any notes and changes you asked for, the plan that was produced
          and a log of how the run went.
        </li>
        <li>
          <strong>A one-way fingerprint of your network address.</strong> It is used only to stop free starter credits being claimed over and over. The
          address itself is not kept.
        </li>
        <li>
          <strong>Purchases.</strong> Which pack you bought and the payment reference. Card details go to the payment provider and never reach Hewn.
        </li>
      </ul>

      <h2>Cookies</h2>
      <p>
        One cookie, <code>hewn_session</code>, keeps your workshop open in this browser. It is essential to the service, is not readable by scripts and is
        not used for tracking. There are no advertising or analytics cookies.
      </p>

      <h2>Who else handles your data</h2>
      <ul>
        <li>
          <strong>OpenAI</strong> processes your photo, description, notes and requested changes to design the plan. That data is sent through its API and handled under its API data
          terms, which include keeping requests for a limited period.
        </li>
        <li>
          <strong>Stripe</strong> processes card payments.
        </li>
        <li>
          <strong>The hosting provider</strong> runs the servers and database the site lives on.
        </li>
      </ul>
      <p>Your data is not sold, and it is not shared with the retailers linked from shopping lists. Following a store link takes you to that store&rsquo;s site under its own privacy policy.</p>

      <h2>Sharing a plan</h2>
      <p>
        Plans are private to your workshop. If you turn on sharing for a plan, anyone with its link can see the plan and the photo it was made from until you
        turn sharing off. The description, notes and changes you typed are not shown to them.
      </p>

      <h2>Deleting your data</h2>
      <p>
        Deleting a plan from your workshop removes the plan, its photo and what you typed for it from the database. Clearing the cookie closes the workshop in that browser; without
        the recovery key nobody, including you, can open it again.
      </p>

      <h2>Children</h2>
      <p>Hewn is meant for adults. Woodworking tools are not toys, and the service is not directed at children.</p>

      <h2>Changes</h2>
      <p>If what is collected or who it is shared with changes, this page changes first. The date at the top shows the latest version.</p>
    </Legal>
  );
}
