import { getChatCreationCapabilities } from "#/lib/chat-creation-capabilities";
import { readCurrentSession } from "#/lib/session.server";

export async function getChatCreationCapabilitiesForCurrentUser() {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  return getChatCreationCapabilities();
}
