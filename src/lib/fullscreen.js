// Full screen for the TV view. Browsers differ: most have requestFullscreen, older Safari and many smart-TV
// browsers only the webkit- version, and Safari on iPhone has neither for a page (only for a single video).
// There the way to fill the screen is the app added to the Home Screen.
import { tr } from './i18n.js';

const isFull = () => Boolean(document.fullscreenElement || document.webkitFullscreenElement);
const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Go full screen, or back out of it. Says what to do instead when this device can't. */
export async function toggleFullscreen() {
  if (isFull()) {
    try { await (document.exitFullscreen?.() ?? document.webkitExitFullscreen?.()); } catch { /* already out */ }
    return;
  }
  const el = document.documentElement;
  const ask = el.requestFullscreen ? () => el.requestFullscreen({ navigationUI: 'hide' })
    : el.webkitRequestFullscreen ? () => el.webkitRequestFullscreen()
    : null;
  if (ask) {
    try {
      // Some browsers never answer, others (older webkit) return nothing: wait a moment, then check it happened.
      await Promise.race([Promise.resolve(ask()).catch(() => {}), new Promise((r) => setTimeout(r, 1200))]);
      await new Promise((r) => setTimeout(r, 200));
      if (isFull()) return;
    } catch { /* refused: explain below */ }
  }
  if (isIos() && !standalone()) {
    alert(tr('iPhone and iPad can’t make a web page full screen. To fill the whole screen: tap Share, then Add to Home Screen, and open Family Games from that icon.'));
  } else if (isIos()) {
    alert(tr('This is already as big as it gets on this device. If you’re showing it on a TV with Screen Mirroring, turn the phone sideways to fill more of the TV.'));
  } else {
    alert(tr('This browser won’t go full screen. Try its own full screen option (often in its menu, or the F11 key on a computer).'));
  }
}
