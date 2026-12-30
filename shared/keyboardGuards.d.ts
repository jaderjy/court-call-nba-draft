export interface KeyboardGuardOptions {
  allowShift?: boolean;
}

export function shouldIgnoreGlobalShortcut(
  e: {
    defaultPrevented?: boolean;
    repeat?: boolean;
    isComposing?: boolean;
    keyCode?: number;
    ctrlKey?: boolean;
    metaKey?: boolean;
    altKey?: boolean;
    shiftKey?: boolean;
    target?: EventTarget | null;
  } | null | undefined,
  opts?: KeyboardGuardOptions
): boolean;
