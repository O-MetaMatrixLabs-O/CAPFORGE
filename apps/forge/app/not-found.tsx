import Link from "next/link";
import { EmptyState, PageHeader } from "./_components/ui";

export default function NotFound() {
  return (
    <div className="page">
      <PageHeader title="Page not found" />
      <EmptyState title="There is nothing at this address.">
        <Link href="/">Back to the overview</Link>
      </EmptyState>
    </div>
  );
}
