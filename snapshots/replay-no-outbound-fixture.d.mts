/** Types for the global replay no-outbound `.mjs` guard fixture. */
export declare const name: string
export declare function apply(ctx: { effect: (fn: () => Promise<unknown>, label?: string) => unknown }): Promise<void>
