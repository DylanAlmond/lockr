export type MessageValue = string | number | Date;

export type MessageValues = Record<string, MessageValue>;

/**
 * A typed message descriptor. The optional phantom property only carries the
 * interpolation contract at compile time; it does not exist at runtime.
 */
export interface MessageDescriptor<V extends MessageValues = MessageValues> {
  readonly id: string;
  readonly defaultMessage: string;
  readonly description: string;
  readonly __values?: V;
}

type MessageSpec = {
  readonly id: string;
  readonly defaultMessage: string;
  readonly description: string;
};

/**
 * Identity helper used to declare extracted message descriptors with typed
 * interpolation values. Descriptors must stay object literals so
 * `formatjs extract` can find them.
 */
export function defineMessages<V extends Record<string, MessageValues>>(messages: {
  readonly [K in keyof V]: MessageSpec;
}): { readonly [K in keyof V]: MessageDescriptor<V[K]> } {
  return messages as { readonly [K in keyof V]: MessageDescriptor<V[K]> };
}
