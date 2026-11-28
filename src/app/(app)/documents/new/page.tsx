import { requirePermission } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import { peekNextDocumentNumber } from "@/lib/documents";
import { DocumentEditor } from "@/components/documents/document-editor";
import { localToday } from "@/lib/utils";
import type { IssuedDocType } from "@prisma/client";

export default async function NewDocumentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePermission("voucher:create");
  const sp = await searchParams;
  const type: IssuedDocType =
    sp.type === "RECEIPT" ? "RECEIPT" : sp.type === "PAYMENT" ? "PAYMENT" : "INVOICE";
  const [number, settings] = await Promise.all([
    peekNextDocumentNumber(type),
    getSettings(),
  ]);

  return (
    <DocumentEditor
      mode="create"
      number={number}
      currency={settings.currency}
      role={user.role}
      initial={{
        type,
        date: localToday(),
        partyName: "",
        partyAddress: "",
        partyPhone: "",
        reference: "",
        narration: "",
        amount: "",
        paymentMethod: "",
        preparedBy: user.name,
        lines: [],
      }}
    />
  );
}
