const status = document.querySelector('.status');

document.querySelectorAll('.cmd button').forEach((button) => {
  let timer;
  button.addEventListener('click', async () => {
    const code = button.previousElementSibling;
    try {
      await navigator.clipboard.writeText(code.textContent);
      button.textContent = 'Tersalin';
      status.textContent = 'Perintah tersalin.';
    } catch {
      getSelection().selectAllChildren(code);
      status.textContent = 'Gagal menyalin otomatis. Teks sudah dipilih, salin secara manual.';
    }
    clearTimeout(timer);
    timer = setTimeout(() => { button.textContent = 'Salin'; status.textContent = ''; }, 2000);
  });
});
