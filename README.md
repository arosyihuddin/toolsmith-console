# Toolsmith landing page

Satu file statis (`index.html`, CSS dan JS di dalamnya), tanpa build step.

Pratinjau: `python3 -m http.server 8000`, lalu buka http://localhost:8000

Konfigurasi Cloudflare Pages ada di `wrangler.toml` (mempublikasikan seluruh folder ini).

Aset terpisah (`style.css`, `app.js`) sempat membalas 504 di toolsmith.indo.dev. Karena itu semuanya disisipkan di `index.html`.
