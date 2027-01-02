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

const root = document.documentElement;
const dark = () => (root.style.colorScheme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
try { root.style.colorScheme = localStorage.getItem('theme') || ''; } catch {}
document.querySelector('.theme').addEventListener('click', () => {
  root.style.colorScheme = dark() ? 'light' : 'dark';
  try { localStorage.setItem('theme', root.style.colorScheme); } catch {}
});

const mast = document.querySelector('.mast');
const float = () => mast.classList.toggle('floating', scrollY > 24);
addEventListener('scroll', float, { passive: true });
float();
