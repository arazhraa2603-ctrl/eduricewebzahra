(() => {
  const form = document.getElementById('login-form');
  const notice = document.getElementById('notice');
  let token = '';
  const show = (text, error = false) => { notice.textContent = text; notice.className = `notice${error ? ' error' : ''}`; };
  fetch('/api/csrf', { credentials: 'same-origin' }).then((r) => r.json()).then((d) => { token = d.csrfToken; }).catch(() => show('Server belum siap. Muat ulang halaman.', true));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button'); button.disabled = true; show('Memeriksa akun…');
    try {
      const data = Object.fromEntries(new FormData(form));
      const response = await fetch('/api/admin/login', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token }, body: JSON.stringify(data) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Login gagal.');
      location.assign('/admin');
    } catch (error) { show(error.message, true); button.disabled = false; }
  });
})();
