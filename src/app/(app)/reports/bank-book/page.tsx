import CashBankBookPage from "@/components/reports/cash-bank-book";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <CashBankBookPage kind="bank" searchParams={searchParams} />;
}
