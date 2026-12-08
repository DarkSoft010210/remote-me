'use strict';

const settings = window.gatewaySettings;
const form = document.getElementById('setup');
const input = document.getElementById('origin');
const save = document.getElementById('save');
const cancel = document.getElementById('cancel');
const edit = document.getElementById('edit');
const retry = document.getElementById('retry');
const formError = document.getElementById('form-error');
const failure = document.getElementById('failure');
const failureMessage = document.getElementById('failure-message');
const loading = document.getElementById('loading');
const currentOrigin = document.getElementById('current-origin');

function render({ origin, mode, editing, error }) {
  const showForm = editing || mode === 'setup';
  const openingForm = showForm && form.hidden;
  currentOrigin.textContent = origin ?? '';
  currentOrigin.title = origin ?? '';
  edit.hidden = !origin || editing;
  cancel.hidden = !origin;
  form.hidden = !showForm;
  loading.hidden = showForm || mode !== 'loading';
  failureMessage.textContent = error;
  failure.hidden = showForm || mode !== 'failed';
  if (openingForm) {
    input.value = origin ?? '';
    formError.textContent = '';
    input.focus();
    input.select();
  }
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  save.disabled = true;
  formError.textContent = '';
  try {
    formError.textContent = (await settings.save(input.value)) ?? '';
  } catch {
    formError.textContent = 'Не удалось сохранить адрес шлюза.';
  } finally {
    save.disabled = false;
  }
});

edit.addEventListener('click', () => settings.edit());
cancel.addEventListener('click', () => settings.cancel());
retry.addEventListener('click', () => settings.retry());
settings.onState(render);
settings.get().then(render);
