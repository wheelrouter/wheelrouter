import type { GatewayModel } from "#/lib/ai/models";

export type RuntimeModelCatalogContext = {
  apiKeyId?: string | null;
  apiKeyHash?: string | null;
  userId: string;
  workspaceId: string | null;
};

export type RuntimeCatalogGatewayModel = GatewayModel & {
  catalogObservedAt: string;
};

export type RuntimeModelCatalogSource = {
  id: string;
  listModels: (
    context: RuntimeModelCatalogContext,
  ) => Promise<Array<RuntimeCatalogGatewayModel>>;
};
