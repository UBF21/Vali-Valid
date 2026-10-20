/**
 * Guards against the classic async-field-validation race: two keystrokes fire two
 * `validateFieldAsync()` calls, and the first (slower) one resolves *after* the second (faster)
 * one — if a consumer blindly applies whichever result arrives last, the stale first result can
 * overwrite the fresher second one in UI state. `FormController` itself stays stateless (each
 * call already resolves independently and correctly for its own value — see round 9), so this
 * guard is the one piece every framework adapter (React/Vue/Svelte/Angular) would otherwise have
 * to reimplement by hand to avoid applying an out-of-order result.
 *
 * Create one guard per field (or per anything that can race with itself) and wrap every call:
 * ```ts
 * const guard = createStaleGuard<string[] | null>();
 * const result = await guard(fc.validateFieldAsync('email', value, allData));
 * if (result === undefined) return; // a newer call already superseded this one — ignore
 * setEmailErrors(result);
 * ```
 * A rejection from `promise` still propagates normally — this only suppresses a *stale resolved*
 * value, never an error.
 */
export function createStaleGuard<T>(): (promise: Promise<T>) => Promise<T | undefined> {
  let latestToken = 0;
  return async (promise: Promise<T>): Promise<T | undefined> => {
    const token = ++latestToken;
    const result = await promise;
    return token === latestToken ? result : undefined;
  };
}
