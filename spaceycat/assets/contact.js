/* The Spacey Cat pages' contact links, by the site's convention (../../contact.js):
 * no harvestable mailto: in the served HTML. Any element with
 * data-contact-email="<mailbox>" is filled in at runtime with a link to that
 * mailbox at the site's domain; the element keeps a readable fallback
 * ("licensing at celadora.net") for readers without JavaScript. The mailbox
 * name lives in that one element, so changing it is a single edit. */
(function () {
  'use strict';
  var DOMAIN = ['celadora', 'net'].join('.');
  function render() {
    var slots = document.querySelectorAll('[data-contact-email]');
    for (var i = 0; i < slots.length; i++) {
      var box = slots[i].getAttribute('data-contact-email');
      if (!/^[a-z0-9.-]+$/i.test(box || '')) continue;
      var address = box + String.fromCharCode(64) + DOMAIN;
      var link = document.createElement('a');
      link.href = 'mailto:' + address;
      link.textContent = address;
      slots[i].textContent = '';
      slots[i].appendChild(link);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render);
  else render();
})();
