# Toolsmith landing page

Situs statis untuk branch `public`, tanpa build step.

Pratinjau lokal: `python3 -m http.server 8000`, lalu buka http://localhost:8000

## Deploy ke GitHub Pages

1. Settings > Pages > Source: pilih **GitHub Actions**.
2. Settings > Environments > `github-pages` > Deployment branches: tambahkan `public`.
3. Push ke `public`, atau jalankan ulang run yang gagal di tab Actions.

File baru yang perlu dipublikasikan harus ditambahkan ke perintah `cp` di `.github/workflows/pages.yml`.
