"use client";

import { FormEvent } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type UserRow = {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
};

export function SettingsForms({
  company,
  settings,
  users,
  canUsers,
}: {
  company: {
    name: string;
    address: string;
    phone: string;
    email: string;
    taxId: string;
  };
  settings: {
    journalPrefix: string;
    journalPadding: number;
    nextJournalSequence: number;
    currency: string;
    largeAmountThreshold: string;
  };
  users: UserRow[];
  canUsers: boolean;
}) {
  const router = useRouter();

  async function post(body: unknown) {
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.error || "Save failed");
    }
  }

  async function saveCompany(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    try {
      await post({
        section: "company",
        name: fd.get("name"),
        address: fd.get("address"),
        phone: fd.get("phone"),
        email: fd.get("email"),
        taxId: fd.get("taxId"),
      });
      toast.success("Company profile saved");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed");
    }
  }

  async function saveNumbering(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    try {
      await post({
        section: "numbering",
        journalPrefix: fd.get("journalPrefix"),
        journalPadding: fd.get("journalPadding"),
        currency: fd.get("currency"),
        largeAmountThreshold: fd.get("largeAmountThreshold"),
      });
      toast.success("Numbering saved");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed");
    }
  }

  async function saveUser(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    try {
      await post({
        section: "user",
        name: fd.get("name"),
        email: fd.get("email"),
        password: fd.get("password"),
        role: fd.get("role"),
      });
      toast.success("User saved");
      (e.target as HTMLFormElement).reset();
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed");
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Company profile</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={saveCompany} className="space-y-3">
            <div>
              <Label>Company name</Label>
              <Input name="name" className="mt-1" defaultValue={company.name} />
            </div>
            <div>
              <Label>Address</Label>
              <Textarea name="address" className="mt-1" defaultValue={company.address} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>Phone</Label>
                <Input name="phone" className="mt-1" defaultValue={company.phone} />
              </div>
              <div>
                <Label>Email</Label>
                <Input name="email" className="mt-1" defaultValue={company.email} />
              </div>
            </div>
            <div>
              <Label>NTN / Tax ID</Label>
              <Input name="taxId" className="mt-1" defaultValue={company.taxId} />
            </div>
            <Button>Save company</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Journal numbering</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={saveNumbering} className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>Prefix</Label>
                <Input
                  name="journalPrefix"
                  className="mt-1"
                  defaultValue={settings.journalPrefix}
                />
              </div>
              <div>
                <Label>Padding</Label>
                <Input
                  name="journalPadding"
                  type="number"
                  className="mt-1"
                  defaultValue={settings.journalPadding}
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Next number will be {settings.journalPrefix}-
              {String(settings.nextJournalSequence).padStart(settings.journalPadding, "0")}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>Currency</Label>
                <Input name="currency" className="mt-1" defaultValue={settings.currency} />
              </div>
              <div>
                <Label>Large amount flag</Label>
                <Input
                  name="largeAmountThreshold"
                  className="mt-1"
                  defaultValue={settings.largeAmountThreshold}
                />
              </div>
            </div>
            <Button>Save numbering</Button>
          </form>
        </CardContent>
      </Card>

      {canUsers && (
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Users & roles</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th className="py-2 text-left">Name</th>
                  <th className="text-left">Email</th>
                  <th className="text-left">Role</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="border-t">
                    <td className="py-2">{u.name}</td>
                    <td>{u.email}</td>
                    <td>{u.role}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <form onSubmit={saveUser} className="grid gap-2 md:grid-cols-5">
              <Input name="name" placeholder="Name" required />
              <Input name="email" type="email" placeholder="Email" required />
              <Input name="password" type="password" placeholder="Password" required />
              <NativeSelect name="role" defaultValue="ACCOUNTANT">
                <option value="ADMIN">Admin</option>
                <option value="MANAGER">Manager</option>
                <option value="ACCOUNTANT">Accountant</option>
                <option value="VIEWER">Viewer</option>
              </NativeSelect>
              <Button>Add user</Button>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
