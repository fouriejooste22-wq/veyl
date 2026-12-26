const form = document.querySelector('form'), note = document.querySelector('p');
form.addEventListener('submit', async e => {
  e.preventDefault(); note.textContent = '';
  try {
    const r = await fetch('/api/login', { method: 'POST', headers: { 'x-jarvis': '1' }, body: JSON.stringify({ password: form.password.value }) });
    if (r.ok) return location.replace('/' + location.hash);
    note.textContent = (await r.json()).error;
  } catch { note.textContent = 'No connection.'; }
});
