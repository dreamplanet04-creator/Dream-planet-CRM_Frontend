import "@testing-library/jest-dom/vitest";

Object.defineProperty(window, "scrollTo", {
  writable: true,
  value: () => {},
});

// Newer Node builds expose a `localStorage` global that is unusable without
// `--localstorage-file`, and it shadows jsdom's implementation. The CRM's demo
// mode persists its session and catalog data in localStorage, so install a small
// in-memory Storage when the environment doesn't provide a working one.
function createMemoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => (data.has(key) ? (data.get(key) as string) : null),
    key: (index) => Array.from(data.keys())[index] ?? null,
    removeItem: (key) => {
      data.delete(key);
    },
    setItem: (key, value) => {
      data.set(key, String(value));
    },
  };
}

function ensureLocalStorage(): void {
  let usable = false;
  try {
    usable = typeof globalThis.localStorage?.setItem === "function";
  } catch {
    usable = false;
  }
  if (usable) return;
  const storage = createMemoryStorage();
  for (const target of [globalThis, window]) {
    try {
      Object.defineProperty(target, "localStorage", {
        value: storage,
        configurable: true,
        writable: true,
      });
    } catch {
      // Non-configurable in this environment; the other target still gets it.
    }
  }
}

ensureLocalStorage();

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});
