// Selection is a browser preference, not a change to the site's shared default.
// Only these known values may reach the preview URL.
const typefaces = new Map([
  ['instrument-serif', 'Instrument Serif'],
  ['syne', 'Syne'],
  ['space-grotesk', 'Space Grotesk'],
  ['manrope', 'Manrope'],
]);
const defaultTypeface = 'syne';
const picker = document.querySelector('#type-picker');
const preview = document.querySelector('#type-preview-site');
const previewName = document.querySelector('#type-preview-name');
const openSite = document.querySelector('#type-open-site');
const status = document.querySelector('#type-selection-status');
const inputs = [...picker.querySelectorAll('input[name="typeface"]')];

function choiceFromUrl() {
  const requested = new URL(window.location.href).searchParams.get('typeface');
  if (typefaces.has(requested)) return requested;
  const preference = document.documentElement.dataset.typeface;
  return typefaces.has(preference) ? preference : defaultTypeface;
}

function selectTypeface(choice, announce = false) {
  if (!typefaces.has(choice)) return;
  const name = typefaces.get(choice);
  const previewUrl = `/?typeface=${choice}`;

  for (const input of inputs) input.checked = input.value === choice;
  document.documentElement.dataset.typeface = choice;
  try { window.localStorage.setItem('kenji-typeface-v2', choice); }
  catch { /* Preview and URL selection also work when browser storage is unavailable. */ }
  previewName.textContent = name;
  preview.title = `${name}で表示したKenjiのサイト`;
  openSite.setAttribute('href', previewUrl);
  // The HTML starts without a src so an initial default cannot overwrite a saved choice.
  // Selecting the current radio must not reload an interactive preview.
  if (preview.getAttribute('src') !== previewUrl) preview.setAttribute('src', previewUrl);

  const comparisonUrl = new URL(window.location.href);
  comparisonUrl.searchParams.set('typeface', choice);
  if (comparisonUrl.href !== window.location.href) {
    window.history.replaceState(window.history.state, '', comparisonUrl);
  }
  if (announce) status.textContent = `${name}を選択しました。`;
}

picker.addEventListener('change', event => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || input.name !== 'typeface' || !input.checked) return;
  selectTypeface(input.value, true);
});

// A radio group needs no custom keyboard handlers: arrows, Space and Tab stay native.
picker.addEventListener('submit', event => event.preventDefault());
window.addEventListener('popstate', () => selectTypeface(choiceFromUrl()));
selectTypeface(choiceFromUrl());
