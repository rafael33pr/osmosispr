// Count contact link clicks without sending phone numbers or message text.
document.addEventListener('click', function (event) {
  const link = event.target.closest?.('a[href]');
  if (!link || typeof window.gtag !== 'function') return;
  const name = link.protocol === 'tel:' ? 'clic_telefono'
    : /^(wa\.me|(?:www\.|api\.|web\.)?whatsapp\.com)$/i.test(link.hostname) || link.protocol === 'whatsapp:' ? 'clic_whatsapp' : null;
  if (name) window.gtag('event', name, {send_to: 'G-ZC7WBSM2EH', transport_type: 'beacon'});
}, true);
