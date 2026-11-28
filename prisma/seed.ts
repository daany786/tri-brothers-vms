import { PrismaClient, AccountType, VoucherType, VoucherStatus } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const ACCOUNTS: {
  code: string;
  name: string;
  type: AccountType;
  isCash?: boolean;
  isBank?: boolean;
}[] = [
  { code: "1000", name: "Cash", type: "ASSET", isCash: true },
  { code: "1010", name: "Petty Cash", type: "ASSET", isCash: true },
  { code: "1100", name: "Bank", type: "ASSET", isBank: true },
  { code: "1110", name: "Bank - Current", type: "ASSET", isBank: true },
  { code: "1200", name: "Accounts Receivable", type: "ASSET" },
  { code: "1300", name: "Inventory", type: "ASSET" },
  { code: "1400", name: "Petrol Advance", type: "ASSET" },
  { code: "2000", name: "Accounts Payable", type: "LIABILITY" },
  { code: "2100", name: "Accrued Expenses", type: "LIABILITY" },
  { code: "3000", name: "Capital", type: "EQUITY" },
  { code: "3100", name: "Drawings", type: "EQUITY" },
  { code: "4000", name: "Sales", type: "INCOME" },
  { code: "4100", name: "Other Income", type: "INCOME" },
  { code: "5000", name: "Purchases", type: "EXPENSE" },
  { code: "5100", name: "Petrol Expense", type: "EXPENSE" },
  { code: "5110", name: "Electricity Expense", type: "EXPENSE" },
  { code: "5120", name: "Salaries Expense", type: "EXPENSE" },
  { code: "5130", name: "Rent Expense", type: "EXPENSE" },
  { code: "5140", name: "Office Supplies", type: "EXPENSE" },
  { code: "5150", name: "Freight Expense", type: "EXPENSE" },
  { code: "5160", name: "Repair & Maintenance", type: "EXPENSE" },
  { code: "5170", name: "Telephone & Internet", type: "EXPENSE" },
  { code: "5180", name: "Miscellaneous Expense", type: "EXPENSE" },
];

async function main() {
  const passwordHash = await bcrypt.hash("password123", 10);

  const admin = await prisma.user.upsert({
    where: { email: "admin@vms.local" },
    update: {},
    create: {
      email: "admin@vms.local",
      name: "Admin User",
      role: "ADMIN",
      passwordHash,
    },
  });
  const manager = await prisma.user.upsert({
    where: { email: "manager@vms.local" },
    update: {},
    create: {
      email: "manager@vms.local",
      name: "Manager (Father)",
      role: "MANAGER",
      passwordHash,
    },
  });
  await prisma.user.upsert({
    where: { email: "accountant@vms.local" },
    update: {},
    create: {
      email: "accountant@vms.local",
      name: "Office Accountant",
      role: "ACCOUNTANT",
      passwordHash,
    },
  });
  await prisma.user.upsert({
    where: { email: "viewer@vms.local" },
    update: {},
    create: {
      email: "viewer@vms.local",
      name: "Read Only",
      role: "VIEWER",
      passwordHash,
    },
  });

  for (const account of ACCOUNTS) {
    await prisma.account.upsert({
      where: { code: account.code },
      update: { name: account.name, type: account.type },
      create: account,
    });
  }

  await prisma.costCenter.upsert({
    where: { name: "Head Office" },
    update: {},
    create: { name: "Head Office" },
  });
  await prisma.costCenter.upsert({
    where: { name: "Warehouse" },
    update: {},
    create: { name: "Warehouse" },
  });
  await prisma.project.upsert({
    where: { name: "General" },
    update: {},
    create: { name: "General" },
  });
  await prisma.project.upsert({
    where: { name: "Import 2026" },
    update: {},
    create: { name: "Import 2026" },
  });

  await prisma.companyProfile.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      name: "TRI BROTHERS",
      address: "ROOM NO # 5, FIRST FLOOR, BARKAT ALI KHAN CENTER, OPP MOCHI GATE, LAHORE",
      phone: "",
      email: "",
      taxId: "",
    },
  });

  await prisma.appSettings.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      journalPrefix: "JV",
      journalPadding: 6,
      nextJournalSequence: 1,
      currency: "PKR",
      largeAmountThreshold: "100000.00",
    },
  });

  const existing = await prisma.voucher.count();
  if (existing === 0 && process.env.SKIP_SAMPLE_VOUCHERS !== "1") {
    const cash = await prisma.account.findUniqueOrThrow({ where: { code: "1000" } });
    const bank = await prisma.account.findUniqueOrThrow({ where: { code: "1100" } });
    const petrol = await prisma.account.findUniqueOrThrow({ where: { code: "5100" } });
    const sales = await prisma.account.findUniqueOrThrow({ where: { code: "4000" } });
    const purchases = await prisma.account.findUniqueOrThrow({
      where: { code: "5000" },
    });
    const payable = await prisma.account.findUniqueOrThrow({
      where: { code: "2000" },
    });
    const electric = await prisma.account.findUniqueOrThrow({
      where: { code: "5110" },
    });

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);

    const samples: {
      journalNumber: string;
      date: Date;
      type: VoucherType;
      narration: string;
      status: VoucherStatus;
      vendorName?: string;
      referenceNumber?: string;
      lines: { accountId: string; debit: string; credit: string; description: string }[];
    }[] = [
      {
        journalNumber: "JV-000001",
        date: yesterday,
        type: "PAYMENT",
        narration: "Being petrol expense for delivery van filled at PSO.",
        status: "APPROVED",
        vendorName: "PSO",
        referenceNumber: "INV-7781",
        lines: [
          { accountId: petrol.id, debit: "8500.00", credit: "0", description: "Van fuel" },
          { accountId: cash.id, debit: "0", credit: "8500.00", description: "Paid in cash" },
        ],
      },
      {
        journalNumber: "JV-000002",
        date: yesterday,
        type: "RECEIPT",
        narration: "Being cash sales for the day.",
        status: "APPROVED",
        lines: [
          { accountId: cash.id, debit: "125000.00", credit: "0", description: "Counter sales" },
          { accountId: sales.id, debit: "0", credit: "125000.00", description: "Cash sales" },
        ],
      },
      {
        journalNumber: "JV-000003",
        date: today,
        type: "PAYMENT",
        narration: "Being electricity bill paid by bank.",
        status: "APPROVED",
        vendorName: "K-Electric",
        referenceNumber: "KE-90211",
        lines: [
          { accountId: electric.id, debit: "42000.00", credit: "0", description: "Shop electricity" },
          { accountId: bank.id, debit: "0", credit: "42000.00", description: "Online transfer" },
        ],
      },
      {
        journalNumber: "JV-000004",
        date: today,
        type: "JOURNAL",
        narration: "Being goods purchased on credit from Al-Fatah Traders.",
        status: "APPROVED",
        vendorName: "Al-Fatah Traders",
        lines: [
          { accountId: purchases.id, debit: "210000.00", credit: "0", description: "Fabric purchase" },
          { accountId: payable.id, debit: "0", credit: "210000.00", description: "Credit purchase" },
        ],
      },
    ];

    for (const sample of samples) {
      const voucher = await prisma.voucher.create({
        data: {
          journalNumber: sample.journalNumber,
          date: sample.date,
          type: sample.type,
          narration: sample.narration,
          status: sample.status,
          vendorName: sample.vendorName,
          referenceNumber: sample.referenceNumber,
          preparedById: admin.id,
          approvedById: sample.status === "APPROVED" ? manager.id : null,
          approvedAt: sample.status === "APPROVED" ? new Date() : null,
          entries: {
            create: sample.lines.map((line, i) => ({
              accountId: line.accountId,
              debit: line.debit,
              credit: line.credit,
              description: line.description,
              lineNumber: i + 1,
            })),
          },
        },
      });
      await prisma.activityLog.create({
        data: {
          action: "VOUCHER_CREATED",
          voucherId: voucher.id,
          userId: admin.id,
          metadata: { journalNumber: sample.journalNumber, seed: true },
        },
      });
    }

    await prisma.appSettings.update({
      where: { id: "default" },
      data: { nextJournalSequence: 5 },
    });
  }

  console.log("Seed complete.");
  console.log("Login accounts (password: password123):");
  console.log("  admin@vms.local       Admin");
  console.log("  manager@vms.local     Manager");
  console.log("  accountant@vms.local  Accountant");
  console.log("  viewer@vms.local      Viewer");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
