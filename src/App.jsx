import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Activity,
  CheckCircle2,
  CircleAlert,
  Pause,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  Zap,
  ZapOff,
} from 'lucide-react'
import {
  AUTO_RUN_INTERVAL_MS,
  FAILURE_THRESHOLD,
  HALF_OPEN_PROBE_LIMIT,
  RECOVERY_WINDOW_MS,
  STATES,
  createInitialState,
  getStateExplanation,
  processRequest,
  resetRequestSeq,
  transitionToHalfOpen,
} from './circuitBreaker'
import './App.css'

function App() {
  const [sim, setSim] = useState(createInitialState)
  const [autoRun, setAutoRun] = useState(false)
  const [countdownMs, setCountdownMs] = useState(null)

  const autoRunIntervalRef = useRef(null)
  const sendRequestRef = useRef(null)

  const sendRequest = useCallback(() => {
    setSim((prev) => processRequest(prev))
  }, [])

  useEffect(() => {
    sendRequestRef.current = sendRequest
  }, [sendRequest])

  // Recovery window: countdown + OPEN → HALF-OPEN transition
  useEffect(() => {
    if (sim.breakerState !== STATES.OPEN || !sim.openUntil) {
      setCountdownMs(null)
      return undefined
    }

    const openUntil = sim.openUntil

    const tick = () => {
      setCountdownMs(Math.max(0, openUntil - Date.now()))
    }

    tick()
    const intervalId = setInterval(tick, 100)
    const timeoutId = setTimeout(() => {
      setCountdownMs(0)
      setSim((prev) => {
        if (prev.breakerState !== STATES.OPEN || prev.openUntil !== openUntil) {
          return prev
        }
        return transitionToHalfOpen(prev)
      })
    }, Math.max(0, openUntil - Date.now()))

    return () => {
      clearInterval(intervalId)
      clearTimeout(timeoutId)
    }
  }, [sim.breakerState, sim.openUntil])

  // Auto-run: one request every 700ms
  useEffect(() => {
    if (!autoRun) return undefined

    autoRunIntervalRef.current = setInterval(() => {
      sendRequestRef.current?.()
    }, AUTO_RUN_INTERVAL_MS)

    return () => {
      if (autoRunIntervalRef.current) {
        clearInterval(autoRunIntervalRef.current)
        autoRunIntervalRef.current = null
      }
    }
  }, [autoRun])

  const setProviderHealthy = (healthy) => {
    setSim((prev) => ({ ...prev, providerHealthy: healthy }))
  }

  const handleReset = () => {
    setAutoRun(false)
    resetRequestSeq()
    setCountdownMs(null)
    setSim(createInitialState())
  }

  const countdownDisplay =
    countdownMs != null ? `${(countdownMs / 1000).toFixed(1)}s` : null

  return (
    <div className="app">
      <header className="header">
        <div className="header-top">
          <h1>Circuit Breaker Simulator</h1>
          <span className="edu-badge">Educational simulation</span>
        </div>
        <p className="subtitle">
          Simulate an AI provider failure and observe how a circuit breaker protects the
          application.
        </p>
      </header>

      <section className="config-row" aria-label="Fixed configuration">
        <div className="config-item">
          <span className="config-label">Failure threshold</span>
          <span className="config-value">{FAILURE_THRESHOLD} consecutive failures</span>
        </div>
        <div className="config-item">
          <span className="config-label">Recovery window</span>
          <span className="config-value">{RECOVERY_WINDOW_MS / 1000} seconds</span>
        </div>
        <div className="config-item">
          <span className="config-label">Half-open probe limit</span>
          <span className="config-value">{HALF_OPEN_PROBE_LIMIT} request</span>
        </div>
      </section>

      <section className="controls" aria-label="Interactive controls">
        <div className="provider-toggle" role="group" aria-label="Provider status">
          <button
            type="button"
            className={`btn btn-toggle ${sim.providerHealthy ? 'active healthy' : ''}`}
            onClick={() => setProviderHealthy(true)}
          >
            <Zap size={14} aria-hidden />
            Provider Healthy
          </button>
          <button
            type="button"
            className={`btn btn-toggle ${!sim.providerHealthy ? 'active failing' : ''}`}
            onClick={() => setProviderHealthy(false)}
          >
            <ZapOff size={14} aria-hidden />
            Provider Failing
          </button>
        </div>

        <div className="action-buttons">
          <button type="button" className="btn btn-primary" onClick={sendRequest}>
            <Send size={14} aria-hidden />
            Send Request
          </button>
          <button
            type="button"
            className={`btn btn-secondary ${autoRun ? 'running' : ''}`}
            onClick={() => setAutoRun((v) => !v)}
          >
            {autoRun ? <Pause size={14} aria-hidden /> : <Play size={14} aria-hidden />}
            {autoRun ? 'Stop Auto-run' : 'Auto-run'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={handleReset}>
            <RotateCcw size={14} aria-hidden />
            Reset
          </button>
        </div>
      </section>

      <section className="states" aria-label="Circuit breaker states">
        {[
          { key: STATES.CLOSED, label: 'CLOSED', cls: 'closed' },
          { key: STATES.OPEN, label: 'OPEN', cls: 'open' },
          { key: STATES.HALF_OPEN, label: 'HALF-OPEN', cls: 'half-open' },
        ].map((s, i) => (
          <div key={s.key} className="state-wrap">
            {i > 0 && (
              <span className="state-arrow" aria-hidden>
                →
              </span>
            )}
            <div
              className={`state-card ${s.cls} ${sim.breakerState === s.key ? 'active' : ''}`}
            >
              <span className="state-label">{s.label}</span>
              {s.key === STATES.OPEN &&
                sim.breakerState === STATES.OPEN &&
                countdownDisplay && (
                  <span className="countdown">Recovery {countdownDisplay}</span>
                )}
            </div>
          </div>
        ))}
      </section>

      <p className="state-explain">
        <Activity size={13} aria-hidden />
        <span>
          {getStateExplanation(sim.breakerState)}
          {sim.breakerState === STATES.CLOSED && sim.consecutiveFailures > 0 && (
            <>
              {' '}
              · Consecutive failures: {sim.consecutiveFailures}/{FAILURE_THRESHOLD}
            </>
          )}
        </span>
      </p>

      <section className="metrics" aria-label="Live metrics">
        <MetricCard
          label="Successful provider calls"
          value={sim.metrics.successfulCalls}
          icon={<CheckCircle2 size={14} />}
          tone="success"
        />
        <MetricCard
          label="Failed provider calls"
          value={sim.metrics.failedCalls}
          icon={<CircleAlert size={14} />}
          tone="danger"
        />
        <MetricCard
          label="Breaker openings"
          value={sim.metrics.breakerOpenings}
          icon={<ShieldAlert size={14} />}
          tone="warn"
        />
        <MetricCard
          label="Short-circuited requests"
          value={sim.metrics.shortCircuited}
          icon={<ZapOff size={14} />}
          tone="amber"
        />
      </section>

      <section className="timeline-section" aria-label="Request timeline">
        <div className="section-head">
          <h2>Request Timeline</h2>
          <div className="legend">
            <span>
              <i className="dot success" /> Success
            </span>
            <span>
              <i className="dot failure" /> Failure
            </span>
            <span>
              <i className="dot short" /> Short-circuited
            </span>
          </div>
        </div>
        <div className="timeline" role="list">
          {sim.timeline.length === 0 ? (
            <span className="timeline-empty">No requests yet</span>
          ) : (
            sim.timeline.map((outcome, idx) => (
              <span
                key={`${idx}-${outcome}`}
                className={`dot ${
                  outcome === 'success'
                    ? 'success'
                    : outcome === 'failure'
                      ? 'failure'
                      : 'short'
                }`}
                role="listitem"
                title={outcome}
              />
            ))
          )}
        </div>
      </section>

      <section className="logs-section" aria-label="Structured event logs">
        <h2>Event Log</h2>
        <div className="logs">
          {sim.logs.length === 0 ? (
            <div className="log-empty">
              Events appear when requests run or the circuit changes state.
            </div>
          ) : (
            sim.logs.map((log) => (
              <div key={log.id} className="log-row">
                <span className="log-time">{log.timestamp}</span>
                <span className="log-event">{log.event}</span>
                <span className="log-id">{log.requestId}</span>
                <span className="log-detail">{log.detail}</span>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="reflection" aria-label="Student reflection">
        <p>
          How can the metrics and logs help you distinguish a provider failure from a request
          blocked by the circuit breaker?
        </p>
      </section>
    </div>
  )
}

function MetricCard({ label, value, icon, tone }) {
  return (
    <div className={`metric-card tone-${tone}`}>
      <div className="metric-label">
        {icon}
        <span>{label}</span>
      </div>
      <div className="metric-value">{value}</div>
    </div>
  )
}

export default App
