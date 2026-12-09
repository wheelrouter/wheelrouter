import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { tanstackStartCookies } from "better-auth/tanstack-start";

import { db, schema } from "#/db";
import { createInvitationDatabaseHooks } from "#/lib/invitation-policy.server";
import { createRuntimeInvitationSessionHooks, createRuntimeInvitationSessionPlugin } from "#/lib/invitation-runtime-policy.server";
import { createAccountAuthOptions } from "#/lib/account-auth-options.server";
import { resetPasswordAtomically } from "#/lib/account-password-reset.server";
import { getGitHubProviderConfig } from "#/lib/github-auth.server";
import { resolvePublicAppUrl } from "#/lib/public-app-url";
import { createAuthOriginResolver } from "#/lib/auth-origin";
import { createWalletAuth } from "#/lib/wallet-auth.server";

const publicAppUrl = resolvePublicAppUrl();
const github = getGitHubProviderConfig();

function createAuth(appUrl: string) {
  return betterAuth({
    baseURL: appUrl,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema,
      transaction: true,
    }),
    ...createAccountAuthOptions({
      appUrl,
      resetPassword: resetPasswordAtomically,
    }),
    databaseHooks: { ...createInvitationDatabaseHooks(), ...createRuntimeInvitationSessionHooks() },
    socialProviders: {
      ...(github ? { github } : {}),
      ...(hasProviderEnv("GOOGLE")
        ? {
            google: {
              clientId: process.env.GOOGLE_CLIENT_ID!,
              clientSecret: process.env.GOOGLE_CLIENT_SECRET,
            },
          }
        : {}),
      ...(hasProviderEnv("WECHAT")
        ? {
            wechat: {
              clientId: process.env.WECHAT_CLIENT_ID!,
              clientSecret: process.env.WECHAT_CLIENT_SECRET!,
              lang: "cn" as const,
              platformType: "WebsiteApp" as const,
            },
          }
        : {}),
      ...(hasProviderEnv("SLACK")
        ? {
            slack: {
              clientId: process.env.SLACK_CLIENT_ID!,
              clientSecret: process.env.SLACK_CLIENT_SECRET,
            },
          }
        : {}),
    },
    trustedOrigins: [appUrl],
    secret: process.env.BETTER_AUTH_SECRET,
    plugins: [createWalletAuth(appUrl), createRuntimeInvitationSessionPlugin(), tanstackStartCookies()],
  });
}

export const auth = createAuth(publicAppUrl);
const resolveAuthOrigin = createAuthOriginResolver();
const instances = new Map([[publicAppUrl, auth]]);

export function getRequestAuth(request: Request) {
  const origin = resolveAuthOrigin(request);
  let instance = instances.get(origin);
  if (!instance) {
    instance = createAuth(origin);
    instances.set(origin, instance);
  }
  return instance;
}

function hasProviderEnv(provider: "GOOGLE" | "SLACK" | "WECHAT") {
  return Boolean(
    process.env[`${provider}_CLIENT_ID`] &&
    process.env[`${provider}_CLIENT_SECRET`],
  );
}
