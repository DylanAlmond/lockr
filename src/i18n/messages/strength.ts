import { defineMessages } from '../defineMessages';

export const strengthMessages = defineMessages<{
  veryWeak: Record<never, never>;
  weak: Record<never, never>;
  fair: Record<never, never>;
  good: Record<never, never>;
  excellent: Record<never, never>;
}>({
  veryWeak: {
    id: 'strength.veryWeak',
    defaultMessage: 'Very Weak',
    description: 'Password strength label for the lowest entropy score band'
  },
  weak: {
    id: 'strength.weak',
    defaultMessage: 'Weak',
    description: 'Password strength label for a low entropy score band'
  },
  fair: {
    id: 'strength.fair',
    defaultMessage: 'Fair',
    description: 'Password strength label for a medium entropy score band'
  },
  good: {
    id: 'strength.good',
    defaultMessage: 'Good',
    description: 'Password strength label for a strong entropy score band'
  },
  excellent: {
    id: 'strength.excellent',
    defaultMessage: 'Excellent',
    description: 'Password strength label for the highest entropy score band'
  }
});
