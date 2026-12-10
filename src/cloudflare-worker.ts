import handler from '@tanstack/react-start/server-entry'

import { runWithRequestDatabase } from './db'
import { runWithBackgroundTasks } from './lib/background-tasks.server'
import { createCloudflareProviderChannelSecretStoreReader } from '#/lib/provider-channel-cloudflare-secret-store.server'
import { runWithProviderChannelSecretStoreReader } from '#/lib/provider-channel-secret-store-context.server'
import { handleSecureHttpRequest } from '#/lib/http-security'

type WorkerEnvironment = {
  HYPERDRIVE: {
    connectionString: string
  }
  PROVIDER_CHANNEL_SECRET_BINDINGS?: string
  [binding: string]: unknown
}

export default {
  async fetch(
    request: Request,
    environment: WorkerEnvironment,
    context: { waitUntil: (task: Promise<unknown>) => void },
  ): Promise<Response> {
    return handleSecureHttpRequest(request, async () => {
      const providerChannelSecretStoreReader =
        createCloudflareProviderChannelSecretStoreReader(environment)

      return runWithBackgroundTasks({ runtime: 'cloudflare', waitUntil: (task) => context.waitUntil(task) }, () => runWithRequestDatabase(
        environment.HYPERDRIVE.connectionString,
        async () => runWithProviderChannelSecretStoreReader(
          providerChannelSecretStoreReader,
          async () => handler.fetch(request),
        ),
      ))
    }, typeof environment.BETTER_AUTH_URL === 'string'
      ? environment.BETTER_AUTH_URL
      : 'https://wheelrouter.com')
  },
}
