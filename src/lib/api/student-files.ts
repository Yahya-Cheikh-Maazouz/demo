// Staff API of the files of a student's administrative file: documents, contracts and amendments.
// Today it stores them through the mock (student-files.ts); tomorrow each function becomes a call to
// the backend. Every call checks the rights again: a file has no public address.

import { getContract } from "@/lib/api/contrats";
import { studentPaperOf } from "@/lib/mock/contracts";
import { fullName, tenantState } from "@/lib/mock/store";
import * as files from "@/lib/mock/student-files";
import { can } from "@/lib/permissions";
import { PAPER_EVALUATION_KEY } from "@/lib/student-dossier";
import type { ActionResult, ContractDetail, Permission, PieceVersion, User } from "@/lib/types";
import { forbidden, ID, readContext, write } from "./staff";

/** Contracts have their own right; an identity document is for who checks the documents; an evaluation report goes with the file. */
function rightFor(user: User, studentId: string, key: string, now: Date, base: Permission): Permission | null {
  const needed: Permission[] = key.startsWith("doc-")
    ? [base, ...(files.isSensitiveFile(user.tenantSlug, studentId, key, now) ? ["documents.valider" as const] : [])]
    : key === PAPER_EVALUATION_KEY ? [base] : [base, "contrats.gerer"];
  return needed.find((permission) => !can(user, permission)) ?? null;
}

/** Type, size and content are checked by the route before this. */
export async function receiveStudentFile(studentId: string, key: string, input: files.FileInput): Promise<ActionResult<{ version: PieceVersion }>> {
  return write("eleves.gerer", [studentId, key], ({ tenant, user, now }): ActionResult<{ version: PieceVersion }> => {
    const missing = rightFor(user, studentId, key, now, "eleves.gerer");
    return missing ? forbidden(missing) : files.writeFile(tenant, { by: fullName(user), origin: "bureau" }, studentId, key, input, now);
  });
}

export type StudentFileAnswer =
  | { kind: "file"; label: string; version: PieceVersion; bytes: Uint8Array | null }
  /** The contract itself, or one of its amendments: the document is made from what is recorded. */
  | { kind: "contract"; detail: ContractDetail; amendmentReference: string | null };

/** Null: no such file in this student's file, whatever the reason. Throws without the right. */
export async function openStudentFile(studentId: string, key: string, version: string | null): Promise<StudentFileAnswer | null> {
  const { user, tenant, now } = await readContext("eleves.voir");
  if (!ID.test(studentId) || !ID.test(key)) return null;
  const missing = rightFor(user, studentId, key, now, "eleves.voir");
  if (missing) throw new Error(forbidden(missing).error);
  const paper = key.startsWith("doc-") ? null : studentPaperOf(tenantState(tenant, now), studentId, key);
  if (paper && !version) {
    const detail = await getContract(paper.contractId);
    return detail && { kind: "contract", detail, amendmentReference: detail.contract.amendments.find((a) => a.id === key)?.reference ?? null };
  }
  const file = files.readFile(tenant, studentId, key, version, now);
  return file && { kind: "file", ...file };
}

/** Every version of the paper evaluation report, latest first. */
export async function getEvaluationCopies(studentId: string): Promise<PieceVersion[]> {
  const { tenant, now } = await readContext("eleves.voir");
  const s = tenantState(tenant, now).students.get(studentId);
  return s ? files.versionsOf(s, PAPER_EVALUATION_KEY).toReversed() : [];
}

/** Copies joined to a contract and its amendments, latest first, by document id. */
export async function getJoinedCopies(studentId: string, keys: string[]): Promise<Record<string, PieceVersion[]>> {
  const { user, tenant, now } = await readContext("eleves.voir");
  const s = tenantState(tenant, now).students.get(studentId);
  if (!s || !can(user, "contrats.gerer")) return {};
  return Object.fromEntries(keys.map((key) => [key, files.versionsOf(s, key).toReversed()]));
}
