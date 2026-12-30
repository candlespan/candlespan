import type { Content } from '@candlespan/core/custom-panel';

/** A form of your page in the dialog. Its look is in deposit.css, with the colors of the chart. */
export const deposit: Content = (element, { close }) => {
  const form = element.appendChild(document.createElement('form'));
  form.className = 'deposit';
  form.innerHTML = `
    <label>Amount, USD <input name="amount" inputmode="decimal" autocomplete="off" required></label>
    <button type="button">Cancel</button>
    <button>Deposit</button>`;
  form.querySelector('button')!.addEventListener('click', close);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    // Ask your server here.
    console.log('pay in', new FormData(form).get('amount'));
    close();
  });
};
