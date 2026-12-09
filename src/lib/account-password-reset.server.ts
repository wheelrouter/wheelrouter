import { and, eq, gt, like } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";

import { db, schema, type Database } from "#/db";

type ResetTransaction = {
  findToken(identifier: string, now: Date): Promise<{ userId: string } | null>;
  lockUser(userId: string): Promise<boolean>;
  consumeToken(identifier: string, now: Date): Promise<boolean>;
  invalidateUserResetTokens(userId: string): Promise<void>;
  replacePassword(userId: string, passwordHash: string): Promise<void>;
  revokeSessions(userId: string): Promise<void>;
};

export type AtomicPasswordResetStore = {
  transaction<T>(work: (tx: ResetTransaction) => Promise<T>): Promise<T>;
};

export class InvalidPasswordResetTokenError extends Error {}

export function createAtomicPasswordReset(input: {
  store: AtomicPasswordResetStore;
  hash?: (password: string) => Promise<string>;
  now?: () => Date;
}) {
  return async (request: { token: string; newPassword: string }) => {
    const passwordHash = await (input.hash ?? hashPassword)(
      request.newPassword,
    );
    const identifier = `reset-password:${request.token}`;
    const now = input.now?.() ?? new Date();

    await input.store.transaction(async (tx) => {
      const token = await tx.findToken(identifier, now);
      if (!token || !(await tx.lockUser(token.userId))) {
        throw new InvalidPasswordResetTokenError();
      }
      // Recheck and consume after taking the user lock. This serializes two
      // valid reset links for the same account and gives exactly one a chance
      // to change credentials.
      if (!(await tx.consumeToken(identifier, now))) {
        throw new InvalidPasswordResetTokenError();
      }
      await tx.invalidateUserResetTokens(token.userId);
      await tx.replacePassword(token.userId, passwordHash);
      await tx.revokeSessions(token.userId);
    });
  };
}

export function createDrizzlePasswordResetStore(
  database: Database = db,
): AtomicPasswordResetStore {
  return {
    transaction: (work) =>
      database.transaction(async (databaseTransaction) => {
        const tx: ResetTransaction = {
          async findToken(identifier, now) {
            const [row] = await databaseTransaction
              .select({ userId: schema.verification.value })
              .from(schema.verification)
              .where(
                and(
                  eq(schema.verification.identifier, identifier),
                  gt(schema.verification.expiresAt, now),
                ),
              )
              .limit(1);
            return row ?? null;
          },
          async lockUser(userId) {
            const [owner] = await databaseTransaction
              .select({ id: schema.user.id })
              .from(schema.user)
              .where(eq(schema.user.id, userId))
              .for("update");
            return Boolean(owner);
          },
          async consumeToken(identifier, now) {
            const rows = await databaseTransaction
              .delete(schema.verification)
              .where(
                and(
                  eq(schema.verification.identifier, identifier),
                  gt(schema.verification.expiresAt, now),
                ),
              )
              .returning({ id: schema.verification.id });
            return rows.length === 1;
          },
          async invalidateUserResetTokens(userId) {
            await databaseTransaction
              .delete(schema.verification)
              .where(
                and(
                  eq(schema.verification.value, userId),
                  like(schema.verification.identifier, "reset-password:%"),
                ),
              );
          },
          async replacePassword(userId, passwordHash) {
            const now = new Date();
            const rows = await databaseTransaction
              .update(schema.account)
              .set({ password: passwordHash, updatedAt: now })
              .where(
                and(
                  eq(schema.account.userId, userId),
                  eq(schema.account.providerId, "credential"),
                ),
              )
              .returning({ id: schema.account.id });
            if (rows.length > 0) return;
            await databaseTransaction.insert(schema.account).values({
              id: crypto.randomUUID(),
              accountId: userId,
              providerId: "credential",
              userId,
              password: passwordHash,
              createdAt: now,
              updatedAt: now,
            });
          },
          async revokeSessions(userId) {
            await databaseTransaction
              .delete(schema.session)
              .where(eq(schema.session.userId, userId));
          },
        };
        return work(tx);
      }),
  };
}

export const resetPasswordAtomically = createAtomicPasswordReset({
  store: createDrizzlePasswordResetStore(),
});
