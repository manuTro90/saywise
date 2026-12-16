/** Modalità privacy: nasconde gli importi in tutta l'app. La scelta resta salvata sul dispositivo. */
export const privacy = $state({ hidden: localStorage.getItem('hideAmounts') === '1' });

export function toggleHidden() {
  privacy.hidden = !privacy.hidden;
  localStorage.setItem('hideAmounts', privacy.hidden ? '1' : '0');
}
