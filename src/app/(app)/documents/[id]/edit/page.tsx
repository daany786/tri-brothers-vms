import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import { getIssuedDocument } from "@/lib/documents";
import { DocumentEditor } from "@/components/documents/document-editor";
import { toDateInputValue } from "@/lib/utils";

export default async function EditDocumentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const [document, settings] = await Promise.all([
    getIssuedDocument(id),
    getSettings(),
  ]);
  if (!document) notFound();

  return (
    <DocumentEditor
      mode="edit"
      documentId={document.id}
      number={document.number}
      currency={settings.currency}
      role={user.role}
      initial={{
        type: document.type,
        date: toDateInputValue(document.date),
        partyName: document.partyName,
        partyAddress: document.partyAddress,
        partyPhone: document.partyPhone,
        reference: document.reference ?? "",
        narration: document.narration,
        amount: String(document.amount),
        paymentMethod: document.paymentMethod,
        preparedBy: document.preparedBy.name,
        lines: document.lines.map((line) => ({
          key: line.id,
          description: line.description,
          quantity: String(line.quantity),
          rate: String(line.rate),
          amount: String(line.amount),
        })),
      }}
    />
  );
}
