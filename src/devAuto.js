// Development only (never in the real app): ?devauto=bid or ?devauto=play starts an online Spades game with computer
// players in Jumbo mode and walks it to the bidding screen or card play, so a phone simulator can be checked by
// screenshots alone.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const btn = (t) => [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === t);

export async function devAuto(step) {
  try {
    Object.keys(localStorage).filter((k) => /spades-join|spades-last-online|^spades-online-table-/.test(k)).forEach((k) => localStorage.removeItem(k));
    localStorage.setItem('family-games-jumbo', '1');
    if (!localStorage.getItem('spades-online-name')) localStorage.setItem('spades-online-name', JSON.stringify('Tester'));
    // Reload once (keeping ?devauto) so the app starts with the name and Jumbo mode set.
    if (!sessionStorage.getItem('devauto-reloaded')) { sessionStorage.setItem('devauto-reloaded', '1'); location.reload(); return; }
    sessionStorage.removeItem('devauto-reloaded');
    history.replaceState(null, '', '/');
    await wait(1500);
    // The Spades choice on the home screen: click its title (the click reaches the choice around it).
    [...document.querySelectorAll('*')].find((x) => x.childElementCount === 0 && x.textContent.trim() === 'Spades')?.click();
    await wait(1200);
    [...document.querySelectorAll('button, [role=button], .choice, a')].find((x) => x.textContent.trim().startsWith('Play Online'))?.click();
    await wait(1500);
    btn('Sit here')?.click();
    await wait(600);
    [...document.querySelectorAll('button')].find((x) => x.textContent.includes('Fill empty seats'))?.click();
    await wait(600);
    btn('Start game')?.click();
    await wait(6500);
    btn('Show my cards')?.click();
    if (step === 'bid') { await wait(1500); showInfo(); return; }
    for (let i = 0; i < 40 && !btn('3'); i++) await wait(400);
    btn('3')?.click();
    await wait(300);
    [...document.querySelectorAll('button')].find((x) => /^Bid 3/.test(x.textContent.trim()))?.click();
  } catch (e) { console.warn('devauto', e); }
}

// What this browser measures, drawn on screen (the simulator can only be screenshotted).
function showInfo() {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:100dvh;visibility:hidden';
  const probe2 = document.createElement('div');
  probe2.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:100vh;visibility:hidden';
  document.body.append(probe, probe2);
  const app = document.querySelector('.app.online');
  const r = app?.getBoundingClientRect();
  const info = document.createElement('pre');
  info.style.cssText = 'position:fixed;left:4px;top:40%;z-index:99999;background:#000c;color:#0f0;font:12px monospace;padding:6px;margin:0;white-space:pre-wrap;max-width:95vw';
  info.textContent = [
    `inner ${innerWidth}x${innerHeight}  vv ${Math.round(visualViewport?.width)}x${Math.round(visualViewport?.height)}`,
    `100dvh=${probe.getBoundingClientRect().height}  100vh=${probe2.getBoundingClientRect().height}`,
    `app rect top ${Math.round(r?.top)} h ${Math.round(r?.height)} w ${Math.round(r?.width)}`,
    `style: ${app?.getAttribute('style')}`,
    `computed zoom ${app && getComputedStyle(app).zoom} scale ${app && getComputedStyle(app).scale}`,
  ].join('\n');
  document.body.append(info);
}
