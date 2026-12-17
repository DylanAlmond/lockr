export type Platform = 'macos' | 'windows' | 'linux';

/**
 * Detect the desktop target from the webview's own strings. Tauri exposes no
 * platform API to the renderer without a plugin, and user agent / platform are
 * available in WKWebView, WebView2 and WebKitGTK.
 */
export function detectPlatform(
  userAgent: string = typeof navigator === 'undefined' ? '' : navigator.userAgent,
  platform: string = typeof navigator === 'undefined' ? '' : navigator.platform
): Platform {
  const source = `${platform} ${userAgent}`;

  if (/mac|darwin|iphone|ipad|ipod/i.test(source)) {
    return 'macos';
  }

  if (/win/i.test(source)) {
    return 'windows';
  }

  return 'linux';
}
