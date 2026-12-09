import { useCallback, useEffect, useRef, useState } from 'react'
import {
  CANDIDATE_ID,
  CANDIDATE_TRACK,
  createLatestObservationGuard,
  initialCandidateSnapshot,
  observeCandidateRuntime,
  type CandidateSnapshot,
} from './runtime-status'

const endpointOrder = ['/healthz', '/readyz', '/version'] as const

export function App() {
  const [snapshot, setSnapshot] = useState<CandidateSnapshot>(initialCandidateSnapshot)
  const [isRefreshing, setIsRefreshing] = useState(true)
  const observationGuard = useRef(createLatestObservationGuard())
  const activeRequest = useRef<AbortController | null>(null)

  const refreshStatus = useCallback(() => {
    const requestId = observationGuard.current.begin()
    activeRequest.current?.abort()
    const controller = new AbortController()
    activeRequest.current = controller
    setIsRefreshing(true)

    void observeCandidateRuntime(fetch, { signal: controller.signal }).then((next) => {
      if (observationGuard.current.isCurrent(requestId) && !controller.signal.aborted) {
        setSnapshot(next)
      }
    }).finally(() => {
      if (observationGuard.current.isCurrent(requestId)) {
        setIsRefreshing(false)
      }
    })
  }, [])

  useEffect(() => {
    refreshStatus()
    return () => {
      observationGuard.current.invalidate()
      activeRequest.current?.abort()
    }
  }, [refreshStatus])

  return (
    <main className="shell">
      <header className="hero">
        <p className="eyebrow">Independent candidate · track {CANDIDATE_TRACK}</p>
        <div className="identity">
          <span className="mark" aria-hidden="true"><span /></span>
          <div>
            <h1>WheelRouter</h1>
            <p>{CANDIDATE_ID}</p>
          </div>
        </div>
        <p className="lede">A read-only shell for the isolated candidate runtime. No account, session, ledger, storage, payment, or provider capability is connected.</p>
      </header>

      <section className="blocker" aria-labelledby="readiness-title">
        <div>
          <p className="status-label">Product readiness</p>
          <h2 id="readiness-title">Not ready</h2>
        </div>
        <p>This scaffold cannot serve product traffic. Every blocker below must be closed by isolated runtime evidence.</p>
      </section>

      <section aria-labelledby="runtime-title">
        <div className="section-heading">
          <div>
            <p className="status-label">Read-only observations</p>
            <h2 id="runtime-title">Runtime status</h2>
          </div>
          <button
            type="button"
            onClick={refreshStatus}
            disabled={isRefreshing}
            aria-busy={isRefreshing}
            aria-describedby="refresh-status"
          >
            {isRefreshing ? 'Refreshing…' : 'Refresh status'}
          </button>
        </div>
        <p id="refresh-status" className="sr-only" role="status" aria-live="polite">
          {isRefreshing ? 'Refreshing runtime status.' : 'Runtime status refreshed.'}
        </p>
        <div className="status-grid">
          {endpointOrder.map((path) => {
            const observation = snapshot.observations[path]
            return (
              <article className={`status-card status-${observation.state}`} key={path}>
                <span className="status-dot" aria-hidden="true" />
                <div><h3>{path}</h3><p>{observation.detail}</p></div>
                <strong>{observation.state.replace('_', ' ')}</strong>
              </article>
            )
          })}
        </div>
      </section>

      <section className="details" aria-labelledby="build-title">
        <div>
          <p className="status-label">Immutable provenance</p>
          <h2 id="build-title">Candidate build</h2>
        </div>
        <dl>
          <div><dt>Release</dt><dd>{snapshot.release}</dd></div>
          <div><dt>Revision</dt><dd>{snapshot.revision}</dd></div>
          <div><dt>Built at</dt><dd>{snapshot.builtAt}</dd></div>
        </dl>
      </section>

      <section className="details" aria-labelledby="blockers-title">
        <div>
          <p className="status-label">Fail-closed gate</p>
          <h2 id="blockers-title">Current blockers</h2>
        </div>
        <ul>{snapshot.blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul>
      </section>
    </main>
  )
}
