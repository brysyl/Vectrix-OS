import { canonicalize, sha256 } from "./canonical";
import type { ProofReceipt } from "./types";

export async function createProof(input: Omit<ProofReceipt, "sha256">): Promise<ProofReceipt> {
  return { ...input, sha256: await sha256(input) };
}

export async function verifyProof(receipt: ProofReceipt): Promise<boolean> {
  const { sha256: digest, ...body } = receipt;
  return digest === await sha256(body);
}

export function proofJson(receipt: ProofReceipt): string {
  return JSON.stringify(receipt, null, 2);
}

export { canonicalize };
