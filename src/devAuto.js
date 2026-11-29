// Development only (never in the real app): ?devauto=bid or ?devauto=play starts an online Spades game with computer
// players in Jumbo mode and walks it to the bidding screen or card play, so a phone simulator can be checked by
// screenshots alone.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const btn = (t) => [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === t);

// Any error, written on the screen (the simulator can only be screenshotted).
function showErrors() {
  const box = document.createElement('pre');
  box.style.cssText = 'position:fixed;left:0;right:0;top:30%;z-index:99999;background:#a00e;color:#fff;font:11px monospace;padding:6px;margin:0;white-space:pre-wrap;display:none';
  document.addEventListener('DOMContentLoaded', () => document.body.append(box));
  if (document.body) document.body.append(box);
  const add = (t) => { box.style.display = 'block'; box.textContent += `${String(t).slice(0, 400)}\n`; };
  addEventListener('error', (e) => add(`${e.message} @${e.filename?.split('/').pop()}:${e.lineno}`));
  addEventListener('unhandledrejection', (e) => add(`promise: ${e.reason?.message ?? e.reason}`));
  const orig = console.error;
  console.error = (...a) => { add(a.map((x) => (x?.stack ?? String(x))).join(' ')); orig(...a); };
}

export async function devAuto(step) {
  showErrors();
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
    if (step === 'game') [...document.querySelectorAll('[role=radio], button')].find((x) => x.textContent.trim() === '250')?.click();
    await wait(300);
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
    if (step !== 'hand' && step !== 'game') return;
    // Play the whole hand: whenever it's this player's turn, the first card that can be played.
    for (let i = 0; i < (step === 'game' ? 4000 : 600); i++) {
      const hand = document.querySelector('.jp-hand, .hand-dock');
      if (document.querySelector('.my-turn, .dock-head') && hand) {
        const c = hand.querySelector('.pcard:not(.dim)');
        const mine = document.querySelector('.jumbo-play.my-turn') || document.querySelector('.dock-head')?.textContent.startsWith('Your turn');
        if (mine && c) {
          c.click();
          await wait(250);
          [...document.querySelectorAll('button')].find((x) => /^Play/.test(x.textContent.trim()))?.click();
        }
      }
      if (step === 'hand' && (document.querySelector('.hand-result, .result-sheet') || /Hand 2/.test(document.body.innerText))) break;
      if (step === 'game') {
        if (document.querySelector('.oops') || /Play again, same seats|Waiting for the host to start another/.test(document.body.innerText)) break;
        // each new hand: show the cards and bid 3
        btn('Show my cards')?.click();
        if (btn('3') && [...document.querySelectorAll('button')].some((x) => x.textContent.trim() === 'Choose your bid')) {
          btn('3').click();
          await wait(300);
          [...document.querySelectorAll('button')].find((x) => /^Bid 3/.test(x.textContent.trim()))?.click();
        }
      }
      await wait(500);
    }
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
