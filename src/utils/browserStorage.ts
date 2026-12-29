const memory = { local: new Map<string, string>(), session: new Map<string, string>() };

function storage(kind: 'local' | 'session') {
  return {
    getItem(key: string) {
      try {
        return window[kind === 'local' ? 'localStorage' : 'sessionStorage'].getItem(key);
      } catch {
        return memory[kind].get(key) ?? null;
      }
    },
    setItem(key: string, value: string) {
      memory[kind].set(key, value);
      try {
        window[kind === 'local' ? 'localStorage' : 'sessionStorage'].setItem(key, value);
      } catch {}
    },
    removeItem(key: string) {
      memory[kind].delete(key);
      try {
        window[kind === 'local' ? 'localStorage' : 'sessionStorage'].removeItem(key);
      } catch {}
    },
  };
}

export const local = storage('local');
export const session = storage('session');

export function hasLocalStorage() {
  try {
    const key = 'hd_storage_probe';
    window.localStorage.setItem(key, '1');
    window.localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
