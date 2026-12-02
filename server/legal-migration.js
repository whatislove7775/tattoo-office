import { createHash } from 'node:crypto';
import { legalSamples } from './domain.js';

// Replace original templates by hash and update specific clauses in the published offer.
const legacyHashes = {
  privacy: new Set(['d35f1dae3711f2079d6e2cfcbe0c0ad978e81e9fcef561397fff780480847deb','60f1733ab5769e15bef4d6cc6b9822115dcabcec35d6326420768691c5215d05']),
  offer: new Set(['a916e4d7ef8fdf541ba32fd1592e3c4ad234fc9e175ce467581e6ea21e3a7b04']),
  consent: new Set(['f27aabfac1e7ad889cb2fe5639c9da080a6d181ec1d55f0d1b611a0f6c9d2422','019fa91a7fa8467a00b44ae81a087828535743e012ac481120e74715cf6b2f89']),
};

export function updateLegalDocuments(settings) {
  let next;
  // The owner confirmed АУСН. Keep the provider's numeric KKT code unset until
  // the AУСН object and the fiscalization scenario are agreed with the provider.
  if (settings.taxationRegime == null || settings.vat == null)
    next = { ...settings, taxationRegime: settings.taxationRegime ?? 'ausn', vat: settings.vat ?? 0 };
  for (const key of Object.keys(legacyHashes)) {
    const text = settings[key];
    if (typeof text !== 'string') continue;
    const hash = createHash('sha256').update(text).digest('hex');
    if (!legacyHashes[key].has(hash)) continue;
    next ||= { ...settings };
    next.legalApproved = false;
    next[key] = legalSamples[key];
  }
  if (typeof settings.offer === 'string') {
    const offer = settings.offer
      .replace('мастер оплачивает 500 ₽ за бронирование рабочего места', 'мастер оплачивает указанную при оформлении сумму за бронирование рабочего места')
      .replace('Плата за бронирование в стоимость доступа не входит.', 'Для новых записей стоимость доступа за первоначальный интервал уменьшается на уплаченную за бронирование сумму.')
      .replace('отображаются 500 ₽, которые можно использовать', 'отображается уплаченная за бронирование сумма, которую можно использовать');
    if (offer !== settings.offer) next = { ...(next || settings), offer };
  }
  return next || settings;
}
