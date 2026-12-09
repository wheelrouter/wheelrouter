import { z } from "zod";

const githubProfileSchema = z.object({
  id: z.union([z.string(), z.number()]),
  login: z.string(),
  name: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  avatar_url: z.string().nullable().optional(),
});

const githubEmailsSchema = z.array(
  z.object({
    email: z.email(),
    primary: z.boolean(),
    verified: z.boolean(),
  }),
);

export function getGitHubProviderConfig(
  readConfig = () => ({
    clientId: process.env.GITHUB_CLIENT_ID,
    clientSecret: process.env.GITHUB_CLIENT_SECRET,
  }),
  fetchGitHub: typeof fetch = fetch,
  createTimeoutSignal: () => AbortSignal = () => AbortSignal.timeout(10_000),
) {
  const config = readConfig();
  const clientId = config.clientId?.trim();
  const clientSecret = config.clientSecret?.trim();
  if (!clientId || !clientSecret) return null;

  return {
    clientId,
    clientSecret,
    async getUserInfo(token: { accessToken?: string }) {
      if (!token.accessToken) return null;
      const headers = {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token.accessToken}`,
        "user-agent": "ai-gateway",
      };
      const signal = createTimeoutSignal();
      try {
        const [profileResponse, emailsResponse] = await Promise.all([
          fetchGitHub("https://api.github.com/user", { headers, signal }),
          fetchGitHub("https://api.github.com/user/emails", {
            headers,
            signal,
          }),
        ]);
        if (!profileResponse.ok || !emailsResponse.ok) return null;
        const profile = githubProfileSchema.safeParse(
          await profileResponse.json(),
        );
        const emails = githubEmailsSchema.safeParse(
          await emailsResponse.json(),
        );
        if (!profile.success || !emails.success) return null;

        const verifiedEmails = emails.data.filter((email) => email.verified);
        const selectedEmail =
          verifiedEmails.find((email) => email.primary) ??
          verifiedEmails.find(
            (email) =>
              email.email.toLowerCase() === profile.data.email?.toLowerCase(),
          ) ??
          verifiedEmails[0];
        if (!selectedEmail) return null;

        return {
          user: {
            id: String(profile.data.id),
            name: profile.data.name || profile.data.login,
            email: selectedEmail.email.toLowerCase(),
            image: profile.data.avatar_url ?? undefined,
            emailVerified: true,
          },
          data: profile.data,
        };
      } catch {
        return null;
      }
    },
  };
}
