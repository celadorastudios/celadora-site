/* celadora.net/spaceycat/play: sends an iPhone or iPad to the App Store and an
 * Android device to Google Play. Computers, and phones with scripts off, keep
 * the two store buttons. The store addresses live in play.html.
 *
 * ?from=name says where the link was used (from=instagram-ad, 30 characters at
 * most). The name is passed on as a campaign tag, so each store's own report
 * can count it: Google Play always, the App Store once APPLE_PROVIDER is filled
 * in. Nothing is stored or sent anywhere else.
 */
(function () {
  'use strict';
  // The "pt" number from any campaign link made in App Store Connect
  // (Analytics, Acquisition, Campaigns). Public, but Apple ignores ct without it.
  var APPLE_PROVIDER = '';
  var HELP_AFTER = 2000; // ms: still here by then means the store may not have opened

  var ios = document.getElementById('store-ios');
  var android = document.getElementById('store-android');
  var status = document.getElementById('play-status');
  var escapeLine = document.getElementById('play-escape');
  var ua = navigator.userAgent;

  // Apple allows 30 characters; anything but letters, digits, _ and - becomes a dash
  var from = (new URLSearchParams(location.search).get('from') || 'play-link').replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 30);
  if (APPLE_PROVIDER) ios.href += '?pt=' + APPLE_PROVIDER + '&ct=' + from + '&mt=8';
  android.href += '&referrer=' + encodeURIComponent('utm_source=' + from + '&utm_medium=link&utm_campaign=spaceycat-play');

  // iPads say they are Macs, but no Mac has a touch screen
  var isIos = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var isAndroid = !isIos && /Android/.test(ua);
  if (!isIos && !isAndroid) return;

  var store = isIos ? 'the App Store' : 'Google Play';
  status.textContent = 'Opening ' + store + '...';

  // Some versions of Instagram and TikTok on iPhone silently refuse to open the
  // App Store. Then the way out is the phone's own browser.
  setTimeout(function () {
    var inApp = isIos && /Instagram|musical_ly|BytedanceWebview|TikTok|FBAN|FBAV/i.test(ua);
    status.textContent = 'Did ' + store + ' not open? Tap your button below.' +
      (inApp ? ' Still nothing? Open the menu at the top of the screen and choose to open this page in your browser.' : '');
    if (isIos && /Instagram/.test(ua)) {
      escapeLine.querySelector('a').href = 'instagram://extbrowser/?url=' + encodeURIComponent(location.href);
      escapeLine.hidden = false;
    }
  }, HELP_AFTER);

  location.replace(isIos ? ios.href : android.href);
})();
