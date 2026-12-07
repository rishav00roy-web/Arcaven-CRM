"use client";

import { ErrorState } from "@/components/ui";
import { errorMessage } from "@/lib/auth";

// Shown if a page inside the app crashes or a data request fails.
export default function AppError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto max-w-lg py-12">
      <ErrorState message={errorMessage(error)} onRetry={reset} />
    </div>
  );
}
