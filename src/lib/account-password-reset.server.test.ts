import { describe, expect, it } from "vitest";

import {
  createAtomicPasswordReset,
  InvalidPasswordResetTokenError,
  type AtomicPasswordResetStore,
} from "./account-password-reset.server";

function fixture(options: { failSessionDelete?: boolean } = {}) {
  let state = {
    password: "old-hash",
    sessions: ["session-a", "session-b"],
    tokens: new Map([
      ["reset-password:valid-token", "user-1"],
      ["reset-password:other-token", "user-1"],
    ]),
  };
  const store: AtomicPasswordResetStore = {
    async transaction(work) {
      const draft = {
        password: state.password,
        sessions: [...state.sessions],
        tokens: new Map(state.tokens),
      };
      const result = await work({
        async findToken(identifier) {
          const userId = draft.tokens.get(identifier);
          return userId ? { userId } : null;
        },
        async lockUser(userId) {
          return userId === "user-1";
        },
        async consumeToken(identifier) {
          return draft.tokens.delete(identifier);
        },
        async invalidateUserResetTokens(userId) {
          for (const [identifier, owner] of draft.tokens) {
            if (owner === userId) draft.tokens.delete(identifier);
          }
        },
        async replacePassword(_userId, passwordHash) {
          draft.password = passwordHash;
        },
        async revokeSessions() {
          if (options.failSessionDelete)
            throw new Error("session-delete-failed");
          draft.sessions = [];
        },
      });
      state = draft;
      return result;
    },
  };
  const reset = createAtomicPasswordReset({
    store,
    hash: async (password) => `hash:${password}`,
    now: () => new Date("2026-09-10T00:00:00Z"),
  });
  return { reset, state: () => state };
}

describe("atomic password reset", () => {
  it("changes the password, revokes sessions and invalidates every reset link in one commit", async () => {
    const subject = fixture();
    await subject.reset({
      token: "valid-token",
      newPassword: "replacement-password",
    });
    expect(subject.state()).toEqual({
      password: "hash:replacement-password",
      sessions: [],
      tokens: new Map(),
    });
    await expect(
      subject.reset({ token: "other-token", newPassword: "another-password" }),
    ).rejects.toBeInstanceOf(InvalidPasswordResetTokenError);
  });

  it("rolls back token consumption and password mutation if session revocation fails", async () => {
    const subject = fixture({ failSessionDelete: true });
    await expect(
      subject.reset({
        token: "valid-token",
        newPassword: "replacement-password",
      }),
    ).rejects.toThrow("session-delete-failed");
    expect(subject.state()).toEqual({
      password: "old-hash",
      sessions: ["session-a", "session-b"],
      tokens: new Map([
        ["reset-password:valid-token", "user-1"],
        ["reset-password:other-token", "user-1"],
      ]),
    });
  });
});
