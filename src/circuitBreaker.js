export const FAILURE_THRESHOLD = 5
export const RECOVERY_WINDOW_MS = 5000
export const HALF_OPEN_PROBE_LIMIT = 1
export const AUTO_RUN_INTERVAL_MS = 700
export const MAX_TIMELINE = 20
export const MAX_LOGS = 5

export const STATES = {
  CLOSED: 'CLOSED',
  OPEN: 'OPEN',
  HALF_OPEN: 'HALF_OPEN',
}

export const OUTCOMES = {
  SUCCESS: 'success',
  FAILURE: 'failure',
  SHORT_CIRCUITED: 'short_circuited',
}

let requestSeq = 0

export function nextRequestId() {
  requestSeq += 1
  return `req_${String(requestSeq).padStart(4, '0')}`
}

export function resetRequestSeq() {
  requestSeq = 0
}

export function createInitialMetrics() {
  return {
    successfulCalls: 0,
    failedCalls: 0,
    breakerOpenings: 0,
    shortCircuited: 0,
  }
}

export function createInitialState() {
  return {
    breakerState: STATES.CLOSED,
    providerHealthy: true,
    consecutiveFailures: 0,
    probesAllowed: HALF_OPEN_PROBE_LIMIT,
    openUntil: null,
    metrics: createInitialMetrics(),
    timeline: [],
    logs: [],
  }
}

function formatTime(date = new Date()) {
  return date.toLocaleTimeString('en-GB', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function pushLog(logs, event, requestId, detail) {
  return [
    {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: formatTime(),
      event,
      requestId,
      detail,
    },
    ...logs,
  ].slice(0, MAX_LOGS)
}

function pushTimeline(timeline, outcome) {
  return [...timeline, outcome].slice(-MAX_TIMELINE)
}

/**
 * Process one simulated request against the circuit breaker.
 * Returns the next state snapshot (immutable).
 */
export function processRequest(state) {
  const requestId = nextRequestId()
  let next = { ...state, metrics: { ...state.metrics }, logs: [...state.logs], timeline: [...state.timeline] }

  if (next.breakerState === STATES.OPEN) {
    next.metrics.shortCircuited += 1
    next.timeline = pushTimeline(next.timeline, OUTCOMES.SHORT_CIRCUITED)
    next.logs = pushLog(
      next.logs,
      'request_short_circuited',
      requestId,
      'Circuit open — provider not called',
    )
    return next
  }

  if (next.breakerState === STATES.HALF_OPEN) {
    if (next.probesAllowed <= 0) {
      next.metrics.shortCircuited += 1
      next.timeline = pushTimeline(next.timeline, OUTCOMES.SHORT_CIRCUITED)
      next.logs = pushLog(
        next.logs,
        'request_short_circuited',
        requestId,
        'Probe already used — request blocked',
      )
      return next
    }

    next.probesAllowed -= 1

    if (next.providerHealthy) {
      next.metrics.successfulCalls += 1
      next.consecutiveFailures = 0
      next.breakerState = STATES.CLOSED
      next.openUntil = null
      next.probesAllowed = HALF_OPEN_PROBE_LIMIT
      next.timeline = pushTimeline(next.timeline, OUTCOMES.SUCCESS)
      next.logs = pushLog(next.logs, 'probe_succeeded', requestId, 'Probe reached healthy provider')
      next.logs = pushLog(next.logs, 'breaker_closed', requestId, 'Circuit restored to CLOSED')
      return next
    }

    next.metrics.failedCalls += 1
    next.consecutiveFailures += 1
    next.breakerState = STATES.OPEN
    next.openUntil = Date.now() + RECOVERY_WINDOW_MS
    next.metrics.breakerOpenings += 1
    next.timeline = pushTimeline(next.timeline, OUTCOMES.FAILURE)
    next.logs = pushLog(next.logs, 'probe_failed', requestId, 'Probe reached failing provider')
    next.logs = pushLog(next.logs, 'breaker_opened', requestId, 'Circuit reopened after failed probe')
    return next
  }

  // CLOSED — request reaches provider
  if (next.providerHealthy) {
    next.metrics.successfulCalls += 1
    next.consecutiveFailures = 0
    next.timeline = pushTimeline(next.timeline, OUTCOMES.SUCCESS)
    next.logs = pushLog(next.logs, 'provider_call_succeeded', requestId, 'Provider returned success')
    return next
  }

  next.metrics.failedCalls += 1
  next.consecutiveFailures += 1
  next.timeline = pushTimeline(next.timeline, OUTCOMES.FAILURE)
  next.logs = pushLog(next.logs, 'provider_call_failed', requestId, 'Provider returned failure')

  if (next.consecutiveFailures >= FAILURE_THRESHOLD) {
    next.breakerState = STATES.OPEN
    next.openUntil = Date.now() + RECOVERY_WINDOW_MS
    next.metrics.breakerOpenings += 1
    next.logs = pushLog(
      next.logs,
      'breaker_opened',
      requestId,
      `${FAILURE_THRESHOLD} consecutive failures — circuit OPEN`,
    )
  }

  return next
}

export function transitionToHalfOpen(state) {
  if (state.breakerState !== STATES.OPEN) return state

  return {
    ...state,
    breakerState: STATES.HALF_OPEN,
    probesAllowed: HALF_OPEN_PROBE_LIMIT,
    openUntil: null,
    logs: pushLog(state.logs, 'breaker_half_open', '—', 'Recovery window elapsed — probing allowed'),
  }
}

export function getStateExplanation(breakerState) {
  switch (breakerState) {
    case STATES.CLOSED:
      return 'Requests reach the provider. Failures are counted; successes reset the streak.'
    case STATES.OPEN:
      return 'Requests are blocked without calling the provider. Waiting for the recovery window.'
    case STATES.HALF_OPEN:
      return 'One probe request is allowed. Success closes the circuit; failure reopens it.'
    default:
      return ''
  }
}
