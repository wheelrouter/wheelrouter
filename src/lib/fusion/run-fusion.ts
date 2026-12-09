import type { FusionResponseEvidence } from "#/lib/fusion/response-evidence";

export type FusionMessage = {
  content: string;
  role: string;
};

export type FusionCallResult<TRecovery> = {
  content: string;
  evidence: FusionResponseEvidence | null;
  error: string | null;
  recovery: TRecovery;
};

export type FusionOrchestrationResult<TRecovery> =
  FusionCallResult<TRecovery> & {
    model: string;
    pending: false;
  };

export const FUSION_SYSTEM_PROMPT =
  "You are a fusion model. You are given a user question and several candidate answers from different AI models. Synthesize a single best answer that is more accurate, complete, and clear than any individual one. Reply in the same language as the question. Do not mention that you were given candidate answers.";

export async function runFusionOrchestration<TRecovery>({
  callModel,
  fuser,
  models,
  onCandidatesComplete,
  prompt,
}: {
  callModel: (
    model: string,
    messages: Array<FusionMessage>,
  ) => Promise<FusionCallResult<TRecovery>>;
  fuser: string;
  models: Array<string>;
  onCandidatesComplete?: (
    candidates: Array<FusionOrchestrationResult<TRecovery>>,
  ) => void;
  prompt: string;
}) {
  const userMessages = [{ role: "user", content: prompt }];
  const candidates = await Promise.all(
    models.map(async (model) => ({
      model,
      ...(await callModel(model, userMessages)),
      pending: false as const,
    })),
  );
  onCandidatesComplete?.(candidates);

  const successful = candidates.filter(
    (candidate) => candidate.content && !candidate.error,
  );
  if (successful.length === 0) {
    return {
      candidates,
      degradationReason: null,
      failureReason: "all_panels_failed" as const,
      fused: null,
    };
  }

  const fusedResult = await callModel(fuser, [
    { role: "system", content: FUSION_SYSTEM_PROMPT },
    {
      role: "user",
      content: `Question:\n${prompt}\n\nCandidate answers:\n${successful
        .map(
          (candidate, index) =>
            `[Candidate ${index + 1} — ${candidate.model}]\n${candidate.content}`,
        )
        .join("\n\n")}\n\nSynthesize the single best answer.`,
    },
  ]);
  const degradationReason =
    fusedResult.error || !fusedResult.content.trim()
      ? ("judge_failed" as const)
      : null;

  return {
    candidates,
    degradationReason,
    failureReason: null,
    fused: { model: fuser, ...fusedResult, pending: false as const },
  };
}
