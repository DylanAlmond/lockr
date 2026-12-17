import type { MessageDescriptor } from '../i18n/defineMessages';
import { colorMessages } from '../i18n/messages/color';
import { strengthMessages } from '../i18n/messages/strength';

/** Password-strength labels indexed by the evaluator's entropy score band. */
export const PASSWORDSTRENGTHS = [
  strengthMessages.veryWeak,
  strengthMessages.weak,
  strengthMessages.fair,
  strengthMessages.good,
  strengthMessages.excellent
] as const;

export interface VaultColor {
  hex: string;
  descriptor: MessageDescriptor<Record<never, never>>;
}

/** Vault swatch colours paired with their accessible colour-name descriptors. */
export const VAULT_COLORS: VaultColor[] = [
  { hex: '#6240BF', descriptor: colorMessages.violet },
  { hex: '#2563EB', descriptor: colorMessages.blue },
  { hex: '#059669', descriptor: colorMessages.green },
  { hex: '#D97706', descriptor: colorMessages.amber },
  { hex: '#DC2626', descriptor: colorMessages.red },
  { hex: '#DB2777', descriptor: colorMessages.pink },
  { hex: '#0891B2', descriptor: colorMessages.cyan },
  { hex: '#4B5563', descriptor: colorMessages.slate }
];
