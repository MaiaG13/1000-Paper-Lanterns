import { addressFields, FieldError } from './account-fields.js';

// Custom order builder: live price quotes, and the checkout address form.
// The server re-prices everything when the order is placed, so the browser never sends a price.
const form = document.querySelector('#builder');
const token = document.querySelector('meta[name="csrf-token"]').content;
const alertBox = form.querySelector('#builder-error');
const status = form.querySelector('#quote-status');
const table = form.querySelector('#price-summary');
const newAddress = form.querySelector('#new-address');
const pricedFields = new Set(['size', 'patternId', 'remote', 'lightingId', 'addOnIds', 'quantity', 'neededBy', 'giftMessage']);
const money = value => '$' + value.toFixed(2);

function design() {
  const data = new FormData(form);
  return {
    size: data.get('size'),
    remote: data.get('remote'),
    patternId: data.get('patternId') ?? '', lightingId: data.get('lightingId') ?? '',
    addOnIds: data.getAll('addOnIds'),
    quantity: data.get('quantity') ?? '', neededBy: data.get('neededBy') ?? '',
    giftMessage: data.get('giftMessage') ?? ''
  };
}

// Checks the browser can do on its own. The server repeats all of them.
function problem(current) {
  if (!current.size) return 'Choose a size.';
  if (!current.patternId) return 'Choose a style.';
  if (!current.lightingId) return 'Choose battery or plug-in lighting.';
  if (!/^\d+$/.test(current.quantity) || +current.quantity < 1 || +current.quantity > 100)
    return 'Quantity must be a whole number from 1 to 100.';
  return '';
}

function syncSize() {
  const size = form.elements.namedItem('size').value;
  const removed = [];
  for (const input of form.querySelectorAll('input[data-sizes]')) {
    const allowedSizes = input.dataset.sizes.split('|').filter(Boolean);
    const available = size ? allowedSizes.includes(size) : allowedSizes.length > 0;    
    const label = input.closest('label');
    if (!available && input.checked) {
      input.checked = false;
      removed.push(label.querySelector('.choice-name').firstChild.textContent.trim());
    }
    input.disabled = !available;
    input.toggleAttribute('data-unavailable', !available);
    label.classList.toggle('unavailable', !available);
    label.querySelector('.choice-price').textContent = available
      ? input.dataset.price : 'Not available for ' + size.toLowerCase() + ' lanterns';
  }
  form.querySelector('#size-notice').textContent = removed.length
    ? 'Removed choices unavailable in ' + size + ': ' + removed.join(', ') + '.' : '';
}

function syncStyle() {
  const selectedStyle = form.querySelector('input[name="patternId"]:checked');
  const allowedSizes = selectedStyle ? selectedStyle.dataset.sizes.split('|') : null;
  for (const input of form.querySelectorAll('input[name="size"]'))
  {
    const available = allowedSizes === null || allowedSizes.includes(input.value);
    if (!available && input.checked){input.checked = false;}
    input.disabled = !available;
    input.closest('label').classList.toggle('unavailable', !available);
  }
}

function showSummary(summary) {
  for (const cell of table.querySelectorAll('[data-money]')) cell.textContent = money(summary[cell.dataset.money]);
  for (const cell of table.querySelectorAll('[data-value]')) cell.textContent = summary[cell.dataset.value];
  for (const row of table.querySelectorAll('[data-row]')) row.hidden = !summary[row.dataset.row];
}

function clearSummary() {
  for (const cell of table.querySelectorAll('[data-money]'))
  {
    cell.textContent = cell.dataset.money === 'optionsTotal' ? '$0.00' : '—';
  }
}

let latest = 0;
let timer;
async function refresh() {
  const request = ++latest;
  const current = design();
  const local = problem(current);
  if (local) {
    table.removeAttribute('aria-busy');
    status.textContent = local;
    table.classList.add('stale');
    clearSummary();
    return;
  }
  table.setAttribute('aria-busy', 'true');
  try {
    const response = await fetch(form.dataset.quoteUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': token },
      body: JSON.stringify(current)
    });
    const result = await response.json();
    if (request !== latest) return; // a newer change is already on its way
    if (!response.ok) {
      status.textContent = result.error || 'Could not update the price.';
      table.classList.add('stale');
      return;
    }
    showSummary(result.summary);
    status.textContent = '';
    table.classList.remove('stale');
  } catch {
    if (request === latest) {
      status.textContent = 'Could not update the price. Check your connection and try again.';
      table.classList.add('stale');
    }
  } finally {
    if (request === latest) table.removeAttribute('aria-busy');
  }
}

function schedule(delay = 300) {
  clearTimeout(timer);
  timer = setTimeout(refresh, delay);
}

function syncAddress() {
  if (!newAddress) return;
  const chosen = form.querySelector('input[name="addressId"]:checked')?.value;
  newAddress.hidden = chosen !== 'new';
  for (const input of newAddress.querySelectorAll('input')) input.required = chosen === 'new';
}

form.addEventListener('change', event => {
  const name = event.target.name;
  if (name === 'size') syncSize();
  if (name === 'patternId') syncStyle();
  if (name === 'addressId') syncAddress();
  if (pricedFields.has(name)) schedule(0);
});

form.addEventListener('input', event => {
  event.target.removeAttribute('aria-invalid');
  if (['quantity', 'neededBy', 'giftMessage'].includes(event.target.name)) schedule();
});

form.addEventListener('submit', event => {
  const fail = (message, field) => {
    event.preventDefault();
    alertBox.textContent = message;
    if (field) {
      field.setAttribute('aria-invalid', 'true');
      field.focus();
    } else alertBox.focus();
  };
  const local = problem(design());
  if (local) return fail(local, local.startsWith('Quantity') ? form.elements.quantity : null);
  if (form.querySelector('input[name="addressId"]:checked')?.value === 'new') {
    try {
      addressFields({ ...Object.fromEntries(new FormData(form)), label: 'Order', isDefault: undefined });
    } catch (error) {
      if (!(error instanceof FieldError)) throw error;
      return fail(error.message, form.elements.namedItem(error.field));
    }
  }
  alertBox.textContent = '';
  form.querySelector('aside button')?.setAttribute('disabled', '');
});

// Re-enable the button if the visitor comes back to this page with the Back button.
window.addEventListener('pageshow', () => form.querySelector('aside button')?.removeAttribute('disabled'));

syncSize();
syncStyle();
syncAddress();
if(problem(design())) refresh();