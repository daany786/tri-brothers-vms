import Link from "next/link";

export default function ForbiddenPage() {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3">
      <h1 className="text-2xl font-semibold">Not allowed</h1>
      <p className="text-sm text-muted-foreground">
        Your role does not have access to this page.
      </p>
      <Link href="/" className="text-sm text-primary">
        Back to dashboard
      </Link>
    </div>
  );
}
