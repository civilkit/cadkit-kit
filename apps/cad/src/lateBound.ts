/** A function from `late` that is looked up when it is called: the shell fills `late` in after the hook has run, so one read during
 *  render is missing on the first render and a render behind after it. */
export function lateBound<T extends object, K extends keyof T>(late: T, key: K): NonNullable<T[K]> {
  return ((...args: unknown[]) => (late[key] as (...a: unknown[]) => unknown)(...args)) as NonNullable<T[K]>;
}
