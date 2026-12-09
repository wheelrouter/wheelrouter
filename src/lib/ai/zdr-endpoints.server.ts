import {
  listGatewayModelEndpointRows,
} from '#/lib/ai/model-endpoints'
import { gatewayModels } from '#/lib/ai/models'
import { authenticateApiRequest } from '#/lib/openai-compatible'

export async function handleZdrEndpointsRequest(request: Request) {
  const authResult = await authenticateApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const allowedModels = new Set(authResult.allowedModels)
  const models =
    authResult.allowedModels.length > 0
      ? gatewayModels.filter((model) => allowedModels.has(model.id))
      : gatewayModels
  const allEndpoints = models.flatMap((model) => listGatewayModelEndpointRows(model))
  const endpoints = allEndpoints.filter((endpoint) => endpoint.zero_data_retention)

  // Match OpenRouter's ZDR endpoint contract: `data` is the endpoint list. The
  // absence of certified ZDR endpoints is represented by an empty array, not by
  // optimistic provider claims or a gateway-specific object wrapper.
  return Response.json({
    data: endpoints,
  })
}
