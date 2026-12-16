const editor = document.querySelector('#review-editor');
const files = editor.querySelector('#review-photos');
const error = editor.querySelector('[role="alert"]');
const button = editor.querySelector('button');
editor.querySelector('#review-upload').hidden = false;

function report(message) {
  error.textContent = message;
  error.focus();
}

editor.addEventListener('submit', async event => {
  event.preventDefault();
  if (button.disabled) return;
  if (!editor.elements.comment.value.trim()) return report('Enter your review.');
  if (files.files.length > 4) return report('Choose up to four photos.');
  if (files.files.length && editor.elements.removePhotos?.checked)
    return report('Choose new photos or remove all photos.');
  const body = new FormData(editor);
  for (const file of files.files) {
    if (!['image/jpeg', 'image/png'].includes(file.type) || !file.size || file.size > 3 * 1024 * 1024)
      return report('Choose JPEG or PNG images up to 3 MB each.');
    body.append('photos', file);
  }
  error.textContent = '';
  button.disabled = true;
  try {
    const response = await fetch(editor.action, {
      method: 'POST', body, headers: { Accept: 'application/json', 'X-CSRF-Token': body.get('_csrf') }
    });
    const result = await response.json();
    if (!response.ok) return report(result.error);
    const target = new URL(result.location, location.origin);
    // Repeated edits can return to the same URL, including its fragment.
    if (target.search === location.search) location.reload();
    else location.assign(target);
  } catch {
    report('Could not confirm your review. Reload this order before retrying.');
  } finally {
    button.disabled = false;
  }
});
