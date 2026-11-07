import { versionSchema } from "../schemas/foundation-schema";

export function assertOwnedRecord(record: { id: string; userId: string } | null, authenticatedUserId: string, requestedId: string): void {
    if (!authenticatedUserId || !record || record.id !== requestedId || record.userId !== authenticatedUserId) throw new Error("Record not found.");
}

/** Inputs are server session identity + validated ID/version, never a client ownership object. */
export function ownedVersionWhere(authenticatedUserId: string, id: string, expectedVersion: number) {
    if (!authenticatedUserId || !id) throw new Error("Authenticated ownership and record ID are required.");
    return { id, userId: authenticatedUserId, version: versionSchema.parse(expectedVersion) };
}

export function assertGoalAssociation(authenticatedUserId: string, goalId: string | null, goal: { id: string; userId: string } | null) {
    if (goalId !== null) assertOwnedRecord(goal, authenticatedUserId, goalId);
}
