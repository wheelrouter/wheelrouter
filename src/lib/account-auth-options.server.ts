import type { BetterAuthOptions } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { createAuthEmailDelivery } from "./auth-email.server";
import { InvalidPasswordResetTokenError } from "./account-password-reset.server";

type AtomicPasswordReset = (input: {
  token: string;
  newPassword: string;
}) => Promise<void>;

export function createAccountAuthOptions(input: {
  appUrl: string;
  delivery?: ReturnType<typeof createAuthEmailDelivery>;
  resetPassword?: AtomicPasswordReset;
  privacyResponseFloorMs?: number;
}): Pick<
  BetterAuthOptions,
  "emailAndPassword" | "emailVerification" | "hooks" | "onAPIError"
> {
  const delivery = input.delivery ?? createAuthEmailDelivery();
  const requestStartedAt = new WeakMap<Request, number>();
  const privacyResponseFloorMs = input.privacyResponseFloorMs ?? 750;
  return {
    onAPIError: { errorURL: `${input.appUrl}/login` },
    hooks: {
      before: createAuthMiddleware(async (context) => {
        if (
          context.request &&
          ["/send-verification-email", "/request-password-reset"].includes(
            context.path,
          )
        ) {
          requestStartedAt.set(context.request, Date.now());
        }
        if (
          [
            "/sign-up/email",
            "/send-verification-email",
            "/request-password-reset",
          ].includes(context.path)
        ) {
          delivery.assertConfigured();
          // Better Auth's default background helper swallows delivery errors.
          // Await email work here; reset handles its privacy-preserving response below.
          return {
            context: {
              context: {
                runInBackgroundOrAwait: async (promise: Promise<unknown>) => {
                  await promise;
                },
              },
            },
          };
        }
        if (context.path === "/reset-password" && input.resetPassword) {
          const body = context.body as Record<string, unknown>;
          const token =
            typeof body.token === "string"
              ? body.token
              : typeof context.query?.token === "string"
                ? context.query.token
                : null;
          const newPassword = body.newPassword;
          if (!token) {
            throw new APIError("BAD_REQUEST", {
              code: "INVALID_TOKEN",
              message: "Invalid token",
            });
          }
          if (typeof newPassword !== "string" || newPassword.length < 8) {
            throw new APIError("BAD_REQUEST", {
              code: "PASSWORD_TOO_SHORT",
              message: "Password too short",
            });
          }
          if (newPassword.length > 128) {
            throw new APIError("BAD_REQUEST", {
              code: "PASSWORD_TOO_LONG",
              message: "Password too long",
            });
          }
          try {
            await input.resetPassword({ token, newPassword });
          } catch (error) {
            if (error instanceof InvalidPasswordResetTokenError) {
              throw new APIError("BAD_REQUEST", {
                code: "INVALID_TOKEN",
                message: "Invalid token",
              });
            }
            throw error;
          }
          return { status: true };
        }
      }),
      after: createAuthMiddleware(async (context) => {
        if (
          !context.request ||
          !["/send-verification-email", "/request-password-reset"].includes(
            context.path,
          )
        )
          return;
        const startedAt = requestStartedAt.get(context.request);
        requestStartedAt.delete(context.request);
        if (startedAt === undefined) return;
        const remaining = privacyResponseFloorMs - (Date.now() - startedAt);
        if (remaining > 0) {
          await new Promise((resolve) => setTimeout(resolve, remaining));
        }
      }),
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      resetPasswordTokenExpiresIn: 3600,
      revokeSessionsOnPasswordReset: true,
      async sendResetPassword({ user, url }) {
        const link = new URL(url);
        link.searchParams.set("callbackURL", `${input.appUrl}/reset-password`);
        try {
          await delivery.send({
            to: user.email,
            purpose: "reset",
            url: link.href,
          });
        } catch {
          // Reset acknowledgement must not reveal whether an account exists.
          console.warn("auth_email_delivery_failed", { purpose: "reset" });
        }
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: false,
      autoSignInAfterVerification: false,
      expiresIn: 3600,
      async sendVerificationEmail({ user, url }, request) {
        const link = new URL(url);
        link.searchParams.set(
          "callbackURL",
          `${input.appUrl}/login?verified=1`,
        );
        try {
          await delivery.send({
            to: user.email,
            purpose: "verify",
            url: link.href,
          });
        } catch (error) {
          if (
            request &&
            new URL(request.url).pathname.endsWith("/send-verification-email")
          ) {
            // A public resend request must not reveal whether this address is
            // an existing unverified account or whether delivery failed.
            console.warn("auth_email_delivery_failed", { purpose: "verify" });
            return;
          }
          throw error;
        }
      },
    },
  };
}
