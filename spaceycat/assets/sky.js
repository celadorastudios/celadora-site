/* The Spacey Cat night sky in motion: a progressive enhancement over the CSS
 * star field in spaceycat.css. On scroll each star layer (.sky > b) moves a
 * little (parallax, a few percent of the scroll), and the faster the page
 * scrolls, the more the nearer stars turn into short streaks, like the
 * game's speed streaks: the streak twins (.k, tail behind the motion) fade
 * in and the round dots (span) dim a little; when the scroll stops they ease
 * back to round twinkling dots. Nothing is scaled.
 *
 * One passive scroll listener wakes a requestAnimationFrame loop that reads
 * scrollY, smooths the speed (rises fast, decays in about half a second) and
 * writes only transform and opacity; the loop stops when the sky is at rest.
 * No network, no storage. Nothing runs with prefers-reduced-motion, and
 * without JavaScript the stars still twinkle.
 */
(function () {
  'use strict';
  var sky = document.querySelector('.sky');
  if (!sky || !window.requestAnimationFrame || !window.matchMedia) return;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var calm = sky.classList.contains('calm');

  var RATE = { l1: 0.02, l2: 0.04, l3: 0.07 };            // px of layer travel per px scrolled
  var TILE = { l1: 480, l2: 640, l3: 800 };               // CSS tile heights: the shift wraps with no visible jump
  var STREAK = calm ? { l2: 0.3 } : { l2: 0.4, l3: 0.6 }; // streak opacity at a hard fling
  var FULL = 7;                                           // scroll speed (px per ms) for full streaks (a hard fling)
  var DECAY = 150;                                        // ms time constant of the ease back (about 0.5 s to rest)

  var layers = Array.prototype.map.call(sky.querySelectorAll(':scope > b'), function (b) {
    var id = b.className;
    return { el: b, id: id, dots: b.querySelector('span'), down: b.querySelector('.k2d, .k3d'), up: b.querySelector('.k2u, .k3u') };
  });
  if (!layers.length) return;

  var speed = 0, lastY = window.scrollY, lastT = 0, running = false;

  function frame(t) {
    var y = window.scrollY;
    var dt = lastT ? Math.min(64, Math.max(1, t - lastT)) : 16;
    var inst = (y - lastY) / dt;
    lastY = y; lastT = t;
    if (Math.abs(inst) > Math.abs(speed)) speed += (inst - speed) * 0.6;   // rise fast
    else speed *= Math.exp(-dt / DECAY);                                   // ease back
    if (Math.abs(speed) < 0.01) speed = 0;
    var k = Math.min(1, Math.abs(speed) / FULL);
    var e = k * k;                                                         // barely visible at normal scrolling
    for (var i = 0; i < layers.length; i++) {
      var L = layers[i], shift = -((y * (RATE[L.id] || 0)) % (TILE[L.id] || 480));
      L.el.style.transform = 'translate3d(0,' + shift.toFixed(1) + 'px,0)';
      var s = STREAK[L.id];
      if (!s) continue;
      if (L.dots) L.dots.style.opacity = (1 - 0.25 * e).toFixed(3);
      if (L.down) L.down.style.opacity = speed > 0 ? (s * e).toFixed(3) : '0';
      if (L.up) L.up.style.opacity = speed < 0 ? (s * e).toFixed(3) : '0';
    }
    if (speed !== 0) { window.requestAnimationFrame(frame); } else { running = false; lastT = 0; }
  }

  function kick() {
    if (reduce.matches || running) return;
    running = true;
    window.requestAnimationFrame(frame);
  }

  window.addEventListener('scroll', kick, { passive: true });
  kick();
})();
