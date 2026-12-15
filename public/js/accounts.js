import { credentials, registration, addressFields } from './account-fields.js';

const form = document.querySelector('[data-account]');
const type = form.dataset.account;
const validate = { login: credentials, signup: registration, address: addressFields }[type];
const alert = form.querySelector('[role="alert"]');
const button = form.querySelector('button');

form.addEventListener('input', event => {
  event.target.removeAttribute('aria-invalid');
  alert.textContent = '';
});

form.addEventListener('submit', async event => {
  const data = new FormData(form);
  try {
    validate(Object.fromEntries(data));
  } catch (error) {
    event.preventDefault();
    alert.textContent = error.message;
    const field = form.elements.namedItem(error.field);
    field.setAttribute('aria-invalid', 'true');
    field.focus();
    return;
  }

  // Login and registration use regular navigation. Address saves also work without JS.
  if (type !== 'address') return;
  event.preventDefault();
  button.disabled = true;
  try {
    const response = await fetch(form.action, {
      method: 'POST', body: new URLSearchParams(data), headers: { Accept: 'application/json' }
    });
    const result = await response.json();
    if (response.ok && result.saved) return location.assign('/profile');
    alert.textContent = result.error || 'Could not save the address. Please try again.';
  } catch {
    alert.textContent = 'Could not confirm the save. Check your profile before trying again.';
  } finally {
    button.disabled = false;
    if (alert.textContent) alert.focus();
  }
});
