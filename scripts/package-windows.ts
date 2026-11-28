import { execSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";

const ROOT = path.resolve(__dirname, "..");
const SQLITE_SCHEMA = path.join(ROOT, "prisma/sqlite/schema.prisma");
const OUT = path.join(ROOT, "dist/VoucherSystem");
const SEED_DIR = path.join(ROOT, "packaging/.tmp-seed");
const SEED_DB = path.join(SEED_DIR, "vms.db");

function run(command: string, extraEnv: Record<string, string> = {}) {
  console.log(`\n> ${command}`);
  execSync(command, {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...process.env, ...extraEnv },
  });
}

function copyDir(from: string, to: string) {
  mkdirSync(path.dirname(to), { recursive: true });
  cpSync(from, to, { recursive: true });
}

async function downloadWindowsNode(destDir: string) {
  const version = process.version.replace(/^v/, "");
  const zipName = `node-v${version}-win-x64.zip`;
  const url = `https://nodejs.org/dist/v${version}/${zipName}`;
  const zipPath = path.join(tmpdir(), zipName);
  mkdirSync(destDir, { recursive: true });
  console.log(`\nDownloading Windows Node ${version}...`);
  try {
    execSync(`curl -fsSL "${url}" -o "${zipPath}"`, { stdio: "inherit" });
    const extract = path.join(tmpdir(), `node-win-${version}`);
    rmSync(extract, { recursive: true, force: true });
    mkdirSync(extract, { recursive: true });
    execSync(`unzip -o "${zipPath}" -d "${extract}"`, { stdio: "inherit" });
    const nested = path.join(extract, `node-v${version}-win-x64`, "node.exe");
    if (!existsSync(nested)) {
      throw new Error("node.exe missing from Windows zip");
    }
    cpSync(nested, path.join(destDir, "node.exe"));
    console.log("Bundled node.exe");
  } catch (error) {
    console.warn(
      "Could not bundle node.exe. The accountant will need Node 20 installed.",
      error,
    );
  }
}

async function main() {
  rmSync(OUT, { recursive: true, force: true });
  rmSync(SEED_DIR, { recursive: true, force: true });
  mkdirSync(SEED_DIR, { recursive: true });

  const sqliteUrl = `file:${SEED_DB}`;

  try {
    run(`npx prisma generate --schema "${SQLITE_SCHEMA}"`, {
      DATABASE_URL: sqliteUrl,
      DB_PROVIDER: "sqlite",
    });
    run(`npx prisma db push --schema "${SQLITE_SCHEMA}" --skip-generate`, {
      DATABASE_URL: sqliteUrl,
      DB_PROVIDER: "sqlite",
    });
    run(`npx tsx prisma/seed.ts`, {
      DATABASE_URL: sqliteUrl,
      DB_PROVIDER: "sqlite",
      SKIP_SAMPLE_VOUCHERS: "1",
    });
    run("npx next build --webpack", {
      DATABASE_URL: sqliteUrl,
      DB_PROVIDER: "sqlite",
      AUTH_SECRET: "local-tri-brothers-vms-do-not-share",
      AUTH_URL: "http://localhost:3000",
    });

    const standalone = path.join(ROOT, ".next/standalone");
    if (!existsSync(standalone)) {
      throw new Error("Next.js standalone output missing (.next/standalone)");
    }

    copyDir(standalone, path.join(OUT, "app"));
    copyDir(path.join(ROOT, ".next/static"), path.join(OUT, "app/.next/static"));
    copyDir(path.join(ROOT, "public"), path.join(OUT, "app/public"));

    const prismaClient = path.join(ROOT, "node_modules/.prisma");
    const prismaNs = path.join(ROOT, "node_modules/@prisma");
    if (existsSync(prismaClient)) {
      copyDir(prismaClient, path.join(OUT, "app/node_modules/.prisma"));
    }
    if (existsSync(prismaNs)) {
      copyDir(prismaNs, path.join(OUT, "app/node_modules/@prisma"));
    }

    mkdirSync(path.join(OUT, "data"), { recursive: true });
    cpSync(SEED_DB, path.join(OUT, "data/vms.db"));
    cpSync(
      path.join(ROOT, "packaging/Start-Voucher-System.bat"),
      path.join(OUT, "Start-Voucher-System.bat"),
    );
    cpSync(
      path.join(ROOT, "packaging/README-WINDOWS.txt"),
      path.join(OUT, "README.txt"),
    );

    await downloadWindowsNode(path.join(OUT, "node"));

    writeFileSync(
      path.join(OUT, "app/.env"),
      [
        "DB_PROVIDER=sqlite",
        "AUTH_SECRET=local-tri-brothers-vms-do-not-share",
        "AUTH_URL=http://localhost:3000",
        "HOSTNAME=127.0.0.1",
        "PORT=3000",
      ].join("\n") + "\n",
    );

    console.log(`\nWindows folder ready: ${OUT}`);
    console.log("Copy that folder to the accountant PC and double-click Start-Voucher-System.bat");
  } finally {
    console.log("\nRestoring PostgreSQL Prisma client for this Mac...");
    run("npx prisma generate");
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
