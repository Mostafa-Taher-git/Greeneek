/** Types for the scenario `.mjs` fixture consumed by the replay hermeticity guard. */
export declare const name: string
export declare function apply(ctx: { effect: (fn: () => Promise<unknown>, label?: string) => unknown }): Promise<void>
