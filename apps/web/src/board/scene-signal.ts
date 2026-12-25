/**
 * «صحنه عوض شد» برای لایه‌هایی که روی بوم می‌نشینند.
 *
 * ⚠️ `onChange`ِ موتور کافی نیست: برای نوشتنِ برنامه‌ای (تغییرِ همکار) صدا زده نمی‌شود. و state ِ `BoardPage` هم نیست تا هر فریمِ کشیدن کلِ
 * صفحه را دوباره رندر نکند.
 */
export interface SceneSignal {
  notify: () => void;
  subscribe: (listener: () => void) => () => void;
  version: () => number;
}

export function createSceneSignal(): SceneSignal {
  const listeners = new Set<() => void>();
  let version = 0;
  return {
    notify: () => {
      version += 1;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    version: () => version,
  };
}
