import { loadRestaurants } from './eatpl';
import type { RestaurantResponse } from './restaurants';

type Listener = (batch: RestaurantResponse) => void;
type Flight = {
  base?: RestaurantResponse;
  listeners: Set<Listener>;
  result: Promise<RestaurantResponse>;
};
let active: Flight | undefined;
const directoryTtlMs = 5 * 60_000;
let recent: { data: RestaurantResponse; expiresAt: number } | undefined;

export function liveDirectory(signal: AbortSignal, onBase?: Listener) {
  signal.throwIfAborted();
  if (recent && Date.now() < recent.expiresAt) return Promise.resolve(recent.data);
  if (!active) {
    const listeners = new Set<Listener>();
    const flight: Flight = { listeners, result: loadRestaurants({}, {
      onBase(batch) {
        flight.base = batch;
        for (const listener of listeners) listener(batch);
      },
    }).then(data => {
      // Share only the last complete, normalized home catalog in this worker.
      if (!data.partial && data.restaurants.length) {
        const entry = { data, expiresAt: Date.now() + directoryTtlMs };
        recent = entry;
        setTimeout(() => { if (recent === entry) recent = undefined; }, directoryTtlMs).unref();
      }
      return data;
    }).finally(() => { active = undefined; }) };
    active = flight;
  }
  const flight = active;
  if (onBase) {
    if (flight.base) onBase(flight.base);
    else flight.listeners.add(onBase);
  }
  // Disconnecting a visitor never cancels another visitor's upstream request.
  const detach = () => { if (onBase) flight.listeners.delete(onBase); };
  signal.addEventListener('abort', detach, { once: true });
  return flight.result.finally(() => {
    detach();
    signal.removeEventListener('abort', detach);
  });
}
