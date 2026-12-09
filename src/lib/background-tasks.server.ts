import { AsyncLocalStorage } from 'node:async_hooks'

type BackgroundContext = { waitUntil: (task: Promise<unknown>) => void; runtime?: 'cloudflare' }
const backgroundContext = new AsyncLocalStorage<BackgroundContext>()

export function isWorkerRequestContext(): boolean {
  return backgroundContext.getStore()?.runtime === 'cloudflare'
}

export function runWithBackgroundTasks<T>(context: BackgroundContext, callback: () => T): T {
  return backgroundContext.run(context, callback)
}

/** Stream reads may resume outside the request's async context. */
export function bindBackgroundTasks<TArgs extends unknown[], TResult>(callback: (...args: TArgs) => TResult): (...args: TArgs) => TResult {
  const context = backgroundContext.getStore()
  return (...args) => context
    ? backgroundContext.run(context, () => callback(...args))
    : callback(...args)
}

/** The task must own its resources: never retain a request-scoped DB connection. */
export function scheduleBackgroundTask(task: Promise<unknown>): void {
  const settled = task.catch(() => {
    console.warn('Background task failed (non-fatal).')
  })
  // Node's persistent process owns its pending network I/O. Workers explicitly
  // retain the execution after the response, including a canceled response body.
  backgroundContext.getStore()?.waitUntil(settled)
}
