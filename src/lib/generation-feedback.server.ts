import { randomUUID } from "node:crypto";

import { and, asc, eq } from "drizzle-orm";

import { db } from "#/db";
import { generationFeedback, usageEvent } from "#/db/schema";
import { currentUsageLedgerScope } from "./usage-ledger-scope.server";

export const GENERATION_FEEDBACK_CATEGORIES = [
  "api_error",
  "billing",
  "formatting",
  "incoherence",
  "incorrect_response",
  "latency",
  "other",
] as const;

export type GenerationFeedbackCategory =
  (typeof GENERATION_FEEDBACK_CATEGORIES)[number];

export type GenerationFeedbackRecord = {
  category: GenerationFeedbackCategory;
  comment: string | null;
  createdAt: Date;
  generationId: string;
  id: string;
};

export function isGenerationFeedbackCategory(
  value: unknown,
): value is GenerationFeedbackCategory {
  return GENERATION_FEEDBACK_CATEGORIES.some((category) => category === value);
}

export async function createGenerationFeedbackForUser(input: {
  apiKeyId?: string | null;
  category: GenerationFeedbackCategory;
  comment?: string | null;
  generationId: string;
  userId: string;
}): Promise<GenerationFeedbackRecord | null> {
  const generationId = input.generationId.trim();

  if (!generationId) {
    return null;
  }

  // Ownership is account-scoped, not key-scoped. A management key must be able
  // to annotate generations created by any inference key in the same account.
  const [ownedGeneration] = await db
    .select({ id: usageEvent.id })
    .from(usageEvent)
    .where(
      and(eq(usageEvent.id, generationId), eq(usageEvent.userId, input.userId), currentUsageLedgerScope()),
    )
    .limit(1);

  if (!ownedGeneration) {
    return null;
  }

  const [created] = await db
    .insert(generationFeedback)
    .values({
      apiKeyId: input.apiKeyId ?? null,
      category: input.category,
      comment: input.comment?.trim() || null,
      generationId,
      id: randomUUID(),
      userId: input.userId,
    })
    .returning({
      category: generationFeedback.category,
      comment: generationFeedback.comment,
      createdAt: generationFeedback.createdAt,
      generationId: generationFeedback.generationId,
      id: generationFeedback.id,
    });

  return created
    ? {
        ...created,
        category: created.category as GenerationFeedbackCategory,
      }
    : null;
}

export async function listGenerationFeedbackForUser(input: {
  generationId: string;
  userId: string;
}): Promise<Array<GenerationFeedbackRecord>> {
  const generationId = input.generationId.trim();

  if (!generationId) {
    return [];
  }

  const rows = await db
    .select({
      category: generationFeedback.category,
      comment: generationFeedback.comment,
      createdAt: generationFeedback.createdAt,
      generationId: generationFeedback.generationId,
      id: generationFeedback.id,
    })
    .from(generationFeedback)
    .innerJoin(
      usageEvent,
      and(
        eq(generationFeedback.generationId, usageEvent.id),
        eq(usageEvent.userId, input.userId),
      ),
    )
    .where(
      and(
        eq(generationFeedback.generationId, generationId),
        eq(generationFeedback.userId, input.userId),
        currentUsageLedgerScope(),
      ),
    )
    .orderBy(asc(generationFeedback.createdAt), asc(generationFeedback.id));

  return rows.map((row) => ({
    ...row,
    category: row.category as GenerationFeedbackCategory,
  }));
}
