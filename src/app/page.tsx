"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { FullPageSpinner } from "@/components/ui";

// "/" just sends people to the client list (or to login, via the app shell).
export default function Home() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/clients/");
  }, [router]);
  return <FullPageSpinner />;
}
