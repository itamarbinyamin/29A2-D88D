// Advertising, from Google's H5 Games Ads (the Ad Placement API of AdSense). With no client nothing is loaded and nothing
// is shown: no script, no empty boxes, and no buttons that promise a reward. What to fill in, and who may: see ADS.md.
export const ADS = {
  client: '',             // the publisher id of the approved account: 'ca-pub-' and its digits. It is public, not a secret.
  test: false,            // true: Google's test advertisements, which pay nothing. Turn off before real players come.
  menuSlot: '',           // digits of a display unit for the home screen. Empty: no advertisement there.
  gap: 180,               // at least this many seconds between two full-screen advertisements
  everyMatches: 2,        // and at least this many finished matches
  perVisit: 6,            // and no more than this many in one visit
  underAge: true,         // asks Google for restricted data processing (EEA, UK, Switzerland): no personal advertisements there
  childDirected: false,   // true if the game is aimed at children under 13
};
