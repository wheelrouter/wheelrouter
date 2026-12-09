import { defineConfig } from 'vite'
import { devtools } from '@tanstack/devtools-vite'

import { tanstackStart } from '@tanstack/react-start/plugin/vite'

import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { nitro } from 'nitro/vite'

const config = defineConfig(({ command }) => {
  const commandScope = command === 'serve' ? 'dev' : 'build'
  const nitroBuildDir =
    process.env.AI_GATEWAY_NITRO_BUILD_DIR?.trim() ||
    `node_modules/.nitro/${commandScope}`
  const viteCacheDir =
    process.env.AI_GATEWAY_VITE_CACHE_DIR?.trim() ||
    `node_modules/.vite/${commandScope}`

  return {
    cacheDir: viteCacheDir,
    resolve: { tsconfigPaths: true },
    plugins: [
      devtools(),
      tailwindcss(),
      tanstackStart(),
      nitro({
        buildDir: nitroBuildDir,
        rollupConfig: { external: [/^@sentry\//] },
        typescript: { generatedTypesDir: `${nitroBuildDir}/types` },
      }),
      viteReact(),
    ],
  }
})

export default config
