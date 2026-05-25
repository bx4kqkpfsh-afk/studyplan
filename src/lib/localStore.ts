import type { AppState, TimerSnapshot } from "../types";

const APP_STATE_KEY = "studyplan:v1:state";
const TIMER_STATE_KEY = "studyplan:v1:timers";

export const emptyState: AppState = {
  skills: [],
  tasks: [],
  resources: [],
  sessions: [],
};

export function createId(prefix: string) {
  return `${prefix}_${crypto.randomUUID()}`;
}

export function loadState(): AppState {
  const raw = localStorage.getItem(APP_STATE_KEY);

  if (!raw) {
    return emptyState;
  }

  try {
    return { ...emptyState, ...JSON.parse(raw) };
  } catch {
    return emptyState;
  }
}

export function saveState(state: AppState) {
  localStorage.setItem(APP_STATE_KEY, JSON.stringify(state));
}

export function loadTimers(): Record<string, TimerSnapshot> {
  const raw = localStorage.getItem(TIMER_STATE_KEY);

  if (!raw) {
    return {};
  }

  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export function saveTimers(timers: Record<string, TimerSnapshot>) {
  localStorage.setItem(TIMER_STATE_KEY, JSON.stringify(timers));
}
