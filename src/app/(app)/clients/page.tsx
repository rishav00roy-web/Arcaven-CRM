"use client";

import { EmptyState, PageHeader } from "@/components/ui";
import { useMember } from "@/lib/auth";

// Placeholder until step 2 (client list) lands.
export default function ClientsPage() {
  const member = useMember();
  return (
    <>
      <PageHeader title="Clients" />
      <EmptyState title={`You're in, ${member.fullName.split(" ")[0]}.`}>
        Login and access checks are working. The client list arrives in the next step.
      </EmptyState>
    </>
  );
}
