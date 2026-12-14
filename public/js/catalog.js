const form = document.querySelector('#filters');
const params = new URLSearchParams(location.search);
for (const select of form.querySelectorAll('select')) select.value = params.get(select.name) || '';

form.addEventListener('submit', async event => {
  event.preventDefault();
  const url = form.action + '?' + new URLSearchParams(new FormData(form));
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Filter request failed');
    const page = new DOMParser().parseFromString(await response.text(), 'text/html');
    document.querySelector('#results').replaceChildren(...page.querySelector('#results').children);
    history.replaceState(null, '', url);
  } catch {
    document.querySelector('#results').textContent = 'Could not load lanterns. Try again.';
  } finally {
    button.disabled = false;
  }
});
