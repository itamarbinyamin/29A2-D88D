// Breaks between screens and rewards for watching. Until an ad account is set up the pictures are the game's own posters
// and earn nothing. With an approved Google "H5 Games Ads" account, put its client id here and real ads take their place.
export const AD_CLIENT = ''; // for example 'ca-pub-0000000000000000'
const SKIP = 5, REWARD = 10;
let el, busy = false, google = false, hooks = { pause() { }, resume() { } };
export function initAds(base, h) {
  hooks = h; el = document.createElement('div'); el.id = 'ad'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Advertisement');
  el.innerHTML = '<div class="adp"></div><i class="adt">AD</i><span class="adc" role="status"></span><button type="button" class="adx" aria-label="Close ad"><svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19" stroke-width="3"/></svg></button><div class="adb"><b></b></div>';
  el.querySelector('.adp').style.backgroundImage = `url(${base}ads.webp)`; document.body.append(el);
  if (AD_CLIENT) { const s = document.createElement('script'); s.async = true; s.crossOrigin = 'anonymous'; s.dataset.adClient = AD_CLIENT; s.dataset.adFrequencyHint = '30s'; s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + AD_CLIENT; s.onload = () => { google = true; push({ preloadAdBreaks: 'on', sound: 'on' }); }; document.head.append(s); }
}
const push = o => (window.adsbygoogle = window.adsbygoogle || []).push(o);
// the game's own poster, full screen. reward: has to be watched to the end, and closing early gives nothing
function poster(reward) {
  return new Promise(done => {
    const a = Math.floor(Math.random() * 8), T = reward ? REWARD : SKIP, p = el.querySelector('.adp'), c = el.querySelector('.adc'), x = el.querySelector('.adx'), b = el.querySelector('.adb b'), t0 = performance.now(); p.style.backgroundPosition = `${a % 2 * 100}% ${Math.floor(a / 2) / 3 * 100}%`; el.hidden = false; x.hidden = !reward;
    let id; const end = ok => { clearInterval(id); el.hidden = true; x.onclick = null; done(ok); }; const tick = () => { const t = (performance.now() - t0) / 1000, left = Math.max(0, Math.ceil(T - t)); b.style.width = Math.min(100, t / T * 100) + '%'; c.textContent = left ? (reward ? `Reward in ${left}` : `Continue in ${left}`) : reward ? 'Reward earned' : ''; if (!left) x.hidden = false; };
    id = setInterval(tick, 200); tick(); x.onclick = () => end((performance.now() - t0) / 1000 >= T);
  });
}
async function run(real, own) { if (busy) return false; busy = true; hooks.pause(); try { return google ? await real() : await own(); } finally { busy = false; hooks.resume(); } }
// a break between two screens; always lets the game go on afterwards
export const adBreak = name => run(() => new Promise(r => push({ type: 'next', name, adBreakDone: () => r(true) })), () => poster(false));
// resolves to true only when the ad was watched to the end
export const adReward = name => run(() => new Promise(r => { let ok = false; push({ type: 'reward', name, beforeReward: show => show(), adDismissed: () => { }, adViewed: () => { ok = true; }, adBreakDone: () => r(ok) }); }), () => poster(true));
