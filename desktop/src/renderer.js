'use strict';

const settings = window.gatewaySettings;
const form = document.getElementById('setup');
const setupTitle = document.getElementById('setup-title');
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

function setFormError(message) {
  formError.textContent = message;
  input.setAttribute('aria-invalid', String(Boolean(message)));
}

function render({ origin, mode, editing, error }) {
  const showForm = editing || mode === 'setup';
  const openingForm = showForm && form.hidden;
  document.body.classList.toggle('connected', mode === 'connected' && !showForm);
  setupTitle.textContent = origin ? 'Изменение адреса' : 'Подключение к шлюзу';
  currentOrigin.textContent = origin ?? '';
  currentOrigin.title = origin ?? '';
  edit.hidden = !origin || editing;
  cancel.hidden = !origin;
  form.hidden = !showForm;
  loading.hidden = showForm || mode !== 'loading';
  failure.hidden = showForm || mode !== 'failed';
  failureMessage.textContent = error;
  if (openingForm) {
    input.value = origin ?? '';
    setFormError('');
    input.focus();
    input.select();
  }
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  save.disabled = true;
  save.textContent = 'Сохраняем…';
  setFormError('');
  try {
    setFormError((await settings.save(input.value)) ?? '');
  } catch {
    setFormError('Не удалось сохранить адрес шлюза.');
  } finally {
    save.disabled = false;
    save.textContent = 'Сохранить и открыть';
    if (!form.hidden && formError.textContent) input.focus();
  }
});

input.addEventListener('input', () => setFormError(''));
edit.addEventListener('click', () => settings.edit());
cancel.addEventListener('click', () => settings.cancel());
retry.addEventListener('click', () => settings.retry());
settings.onState(render);
settings.get().then(render);
