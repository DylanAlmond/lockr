export interface BootEnvironment {
  platform: string;
  userAgent: string;
  supportsHasSelector: boolean;
}

export const UNSUPPORTED_TITLE = 'Lockr cannot run on this Linux system';

export const UNSUPPORTED_DETAIL =
  'Lockr requires a Linux WebKitGTK runtime with CSS :has() support (WebKitGTK 2.36 or newer). Update WebKitGTK or install a supported version of your Linux distribution, then reopen Lockr.';

export function isLinuxPlatform(platform: string, userAgent: string): boolean {
  const identity = `${platform} ${userAgent}`;
  return /linux/i.test(identity) && !/android/i.test(identity);
}

export function detectEnvironment(): BootEnvironment {
  if (typeof navigator === 'undefined') {
    return { platform: '', userAgent: '', supportsHasSelector: false };
  }

  let supportsHasSelector = false;
  if (typeof CSS !== 'undefined' && typeof CSS.supports === 'function') {
    try {
      supportsHasSelector = CSS.supports('selector(:has(*))');
    } catch {
      supportsHasSelector = false;
    }
  }

  return {
    platform: navigator.platform ?? '',
    userAgent: navigator.userAgent ?? '',
    supportsHasSelector
  };
}

export function shouldBlockBoot(environment: BootEnvironment = detectEnvironment()): boolean {
  return (
    isLinuxPlatform(environment.platform, environment.userAgent) && !environment.supportsHasSelector
  );
}

export function renderUnsupportedScreen(doc: Document = document): void {
  const root = doc.getElementById('app') ?? doc.body;
  if (!root) return;

  root.replaceChildren();

  const main = doc.createElement('main');
  main.className = 'unsupported-screen';

  const heading = doc.createElement('h1');
  heading.textContent = UNSUPPORTED_TITLE;

  const detail = doc.createElement('p');
  detail.textContent = UNSUPPORTED_DETAIL;

  main.append(heading, detail);
  root.append(main);
}
