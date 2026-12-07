/**
 * Tiny typed event bus so features can react to each other without
 * prop-drilling or a global store. Keep payloads small and explicit.
 */
export interface AppEvents {
  'receipt:uploaded': { requestId: string; url: string }
}

type Listener = (payload: unknown) => void

const listeners = new Map<keyof AppEvents, Set<Listener>>()

export function on<K extends keyof AppEvents>(
  event: K,
  handler: (payload: AppEvents[K]) => void,
): () => void {
  const set = listeners.get(event) ?? new Set<Listener>()
  set.add(handler as unknown as Listener)
  listeners.set(event, set)

  return () => {
    set.delete(handler as unknown as Listener)
    if (set.size === 0) listeners.delete(event)
  }
}

export function emit<K extends keyof AppEvents>(event: K, payload: AppEvents[K]): void {
  listeners.get(event)?.forEach((handler) => handler(payload))
}
