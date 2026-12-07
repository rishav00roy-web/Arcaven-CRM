import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 px-6 text-center">
      <p className="text-lg font-semibold">Page not found</p>
      <p className="text-sm text-navy-500">This page doesn&apos;t exist or was moved.</p>
      <Link href="/clients/" className="text-sm font-medium text-accent hover:underline">
        Go to clients
      </Link>
    </main>
  );
}
