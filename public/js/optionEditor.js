const form = document.querySelector('#option-editor');
const { type, price, description } = form.elements;
const sizes = [...form.querySelectorAll('[name="allowedSizes"]')];

function validate() {
  sizes[0].setCustomValidity(sizes.some(size => size.checked) ? '' : 'Choose at least one size.');
  description.setCustomValidity(description.value.trim() ? '' : 'Enter a description.');
  price.setCustomValidity(type.value === 'color' && price.valueAsNumber !== 0
    ? 'Enter 0 for colors. Shop settings determine the extra color charge.' : '');
}

form.addEventListener('input', validate);
validate();
