import { loadRestaurants } from './eatpl';
import type { RestaurantResponse } from './restaurants';

type Listener = (batch: RestaurantResponse) => void;
type Flight = {
  base?: RestaurantResponse;
  listeners: Set<Listener>;
  result: Promise<RestaurantResponse>;
};
let active: Flight | undefined;

// Only join unfinished home requests. Drop the directory as soon as the lookup settles.
export function liveDirectory(signal: AbortSignal, onBase?: Listener) {
  signal.throwIfAborted();
  if (!active) {
    const listeners = new Set<Listener>();
    const flight: Flight = { listeners, result: loadRestaurants({}, {
      onBase(batch) {
        flight.base = batch;
        for (const listener of listeners) listener(batch);
      },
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
