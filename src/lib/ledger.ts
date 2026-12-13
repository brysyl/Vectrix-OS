import { promises as fs } from "node:fs";
import path from "node:path";
import type { AuditRun } from "./types";

const ledgerPath = path.join(process.cwd(), "data", "audit-ledger.json");
let writeQueue = Promise.resolve();

async function read(): Promise<AuditRun[]> {
  try {
    return JSON.parse(await fs.readFile(ledgerPath, "utf8")) as AuditRun[];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

async function atomicWrite(runs: AuditRun[]) {
  await fs.mkdir(path.dirname(ledgerPath), { recursive: true });
  const tmp = `${ledgerPath}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(runs, null, 2), "utf8");
  await fs.rename(tmp, ledgerPath);
}

export async function getRuns(): Promise<AuditRun[]> {
  return read();
}

export async function saveRun(run: AuditRun): Promise<AuditRun[]> {
  writeQueue = writeQueue.then(async () => {
    const runs = await read();
    const next = [run, ...runs.filter((item) => item.id !== run.id)].slice(0, 100);
    await atomicWrite(next);
  });
  await writeQueue;
  return read();
}
