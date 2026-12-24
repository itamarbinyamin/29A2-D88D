// Advertisements between matches, and ones that a player chooses to watch for a reward.
// Speaks the Ad Placement API: https://developers.google.com/ad-placement . The game never waits for it: no account, no
// network, a blocker or no advertisement to show all mean that play simply goes on.
import { ADS } from './config.js';

const SCRIPT = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=';
export class Ads {
  // pause and resume: the game stops and goes quiet while an advertisement covers it. sound(): is it playing sound?
  constructor({ config = ADS, pause = () => {}, resume = () => {}, sound = () => true, now = () => Date.now() } = {}) {
    Object.assign(this, { config, pause, resume, sound, now, state: 'off', last: 0, shown: 0, matches: 0, offers: new Map() });
    this.on = /^ca-pub-\d{10,20}$/.test(config.client) && !window.claude;
  }

  // Called from the first tap in the page.
  start() {
    if (!this.on || this.state !== 'off') return; this.state = 'loading'; this.last = this.now(); window.adsbygoogle ||= [];
    const s = document.createElement('script'), c = this.config; s.async = true; s.crossOrigin = 'anonymous'; s.src = SCRIPT + c.client; s.dataset.adFrequencyHint = Math.max(30, c.gap) + 's';
    if (c.test) s.dataset.adbreakTest = 'on'; if (c.underAge) s.dataset.tagForUnderAgeOfConsent = '1'; if (c.childDirected) s.dataset.tagForChildDirectedTreatment = '1';
    s.onload = () => { if (this.state === 'loading') this.state = 'loaded'; }; s.onerror = () => { this.state = 'failed'; this.offers.clear(); };
    document.head.append(s); this.push({ preloadAdBreaks: 'on', sound: this.sound() ? 'on' : 'off', onReady: () => { this.state = 'ready'; } });
  }
  push(o) { try { window.adsbygoogle.push(o); return true; } catch { return false; } }           // adBreak() and adConfig() are both this
  sounds(on) { if (this.state === 'ready') this.push({ sound: on ? 'on' : 'off' }); }
  matchDone() { this.matches++; }

  // A full-screen advertisement at a natural pause. Resolves when the game may go on, whether or not one was shown.
  between(name, type = 'next') {
    const c = this.config, t = this.now(); if (this.state !== 'ready' || this.busy || this.shown >= c.perVisit || this.matches < c.everyMatches || t - this.last < c.gap * 1000) return Promise.resolve('skipped');
    return new Promise(done => {
      this.busy = true; let covered = false, timer; const end = why => { if (!this.busy) return; this.busy = false; clearTimeout(timer); if (covered) { covered = false; this.resume(); } done(why); };
      timer = setTimeout(() => end('timeout'), 3000);                                              // it never answered
      const ok = this.push({ type, name, beforeAd: () => { covered = true; this.shown++; this.last = this.now(); this.matches = 0; this.pause(); clearTimeout(timer); timer = setTimeout(() => end('timeout'), 120000); },
        afterAd: () => { if (covered) { covered = false; this.resume(); } }, adBreakDone: i => end(i?.breakStatus || 'done') });
      if (!ok) end('error');
    });
  }

  // Asks for one advertisement with a reward. ready(watch) is called only if there is one: show the button then, and call
  // watch() from its tap. paid(receipt) is called once, only after Google says that it was watched to the end.
  offer(name, { ready, paid, gone = () => {} }) {
    if (this.state !== 'ready') { gone('off'); return () => {}; }
    this.offers.get(name)?.(); const receipt = `${this.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`; let live = true, asked = false, seen = false, covered = false; const drop = () => { live = false; this.offers.delete(name); }; this.offers.set(name, drop);
    this.push({ type: 'reward', name, beforeReward: show => { if (live) ready(() => { if (!live || asked) return; asked = true; show(); }); },
      beforeAd: () => { covered = true; this.last = this.now(); this.pause(); }, afterAd: () => { if (covered) { covered = false; this.resume(); } },
      adViewed: () => { if (asked && !seen) { seen = true; paid(receipt); } }, adDismissed: () => {},
      adBreakDone: i => { if (covered) { covered = false; this.resume(); } if (live) { drop(); gone(i?.breakStatus || 'done'); } } });
    return drop;
  }

  // The one place for a quiet advertisement: the home screen, away from the game's controls, gone as soon as play begins.
  menu(box) {
    if (this.state !== 'ready' || !/^\d{6,14}$/.test(this.config.menuSlot) || box.firstChild) return; const i = document.createElement('ins'); i.className = 'adsbygoogle'; i.style.cssText = 'display:block;width:100%;height:60px'; i.dataset.adClient = this.config.client; i.dataset.adSlot = this.config.menuSlot; if (this.config.test) i.dataset.adtest = 'on';
    const label = document.createElement('small'); label.textContent = 'פרסומת'; box.append(label, i); box.hidden = false; box.classList.add('wait'); new MutationObserver(() => { box.classList.remove('wait'); box.hidden = i.dataset.adStatus !== 'filled'; }).observe(i, { attributes: true, attributeFilter: ['data-ad-status'] }); this.push({});
  }
}
