import {
  detectEnvironment,
  renderUnsupportedScreen,
  shouldBlockBoot,
  type BootEnvironment
} from './support-gate';

export interface BootOptions {
  environment?: BootEnvironment;
  renderUnsupported?: (doc?: Document) => void;
  mount?: () => void | Promise<void>;
}

export function boot(options: BootOptions = {}): boolean {
  const environment = options.environment ?? detectEnvironment();

  if (shouldBlockBoot(environment)) {
    (options.renderUnsupported ?? renderUnsupportedScreen)();
    return false;
  }

  const mount = options.mount ?? mountApp;
  void mount();
  return true;
}

async function mountApp(): Promise<void> {
  const { mountLockrApp } = await import('./app');
  mountLockrApp();
}
