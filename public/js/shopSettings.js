const form = document.querySelector('#shop-settings');
const tiers = document.querySelector('#discounts');
const add = form.querySelector('[value="add"]');
const template = document.querySelector('#tier-template');

function validateTiers() {
  const seen = new Set();
  for (const input of tiers.querySelectorAll('[name="minQuantity"]')) {
    const quantity = input.valueAsNumber;
    input.setCustomValidity(seen.has(quantity) ? 'Use a different minimum quantity for each tier.' : '');
    if (Number.isInteger(quantity)) seen.add(quantity);
  }
}

tiers.addEventListener('input', validateTiers);
form.addEventListener('submit', event => {
  const button = event.submitter;
  if (!button || button.value === 'save') return;
  event.preventDefault();
  if (button === add) {
    tiers.append(template.content.cloneNode(true));
    tiers.lastElementChild.querySelector('input').focus();
  } else {
    const row = button.closest('.discount-tier');
    const next = row.nextElementSibling ?? row.previousElementSibling;
    row.remove();
    (next?.querySelector('input') ?? add).focus();
  }
  validateTiers();
});
validateTiers();
