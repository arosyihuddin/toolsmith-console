<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { onMount } from "svelte";
  import { Eye, EyeOff, Globe, KeyRound, Lock, Pencil, Plus, ShieldCheck, Trash2, X } from "@lucide/svelte";
  import { Badge, Button, ConfirmDialog, EmptyState, IconButton, Input, ListSkeleton, Modal, Panel, SearchInput, Switch } from "$lib/components/ui";
  import { credentialsApi, errorMessage } from "$lib/api";
  import { toast } from "$lib/stores/toast.svelte";
  import type { BrowserCredential, BrowserCredentialInput } from "$lib/types";

  let items = $state<BrowserCredential[]>([]);
  let loading = $state(true);
  let error = $state("");
  let encryptionConfigured = $state(true);
  let search = $state("");

  let formOpen = $state(false);
  let editing = $state<BrowserCredential | null>(null);
  let saving = $state(false);
  let formError = $state("");
  let form = $state({ name: "", label: "", username: "", password: "", domainInput: "", domains: [] as string[], hideUsername: false });
  let showPassword = $state(false);
  let deleteTarget = $state<BrowserCredential | null>(null);

  const filtered = $derived.by(() => {
    const query = search.trim().toLowerCase();
    if (!query) return items;
    return items.filter((item) => `${item.name} ${item.label} ${item.username} ${item.domains.join(" ")}`.toLowerCase().includes(query));
  });

  async function load() {
    error = "";
    try {
      const response = await credentialsApi.list();
      items = response.credentials;
      encryptionConfigured = response.encryptionConfigured;
    } catch (reason) {
      error = errorMessage(reason, "Gagal memuat akun");
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    void load();
    const onInstanceChange = () => { loading = true; items = []; void load(); };
    window.addEventListener("toolsmith-console:instance-change", onInstanceChange);
    return () => window.removeEventListener("toolsmith-console:instance-change", onInstanceChange);
  });

  // A friendly slug from the label, e.g. "Toko Budi" → "toko-budi".
  const slug = (value: string) => value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64);

  function openAdd() {
    editing = null;
    form = { name: "", label: "", username: "", password: "", domainInput: "", domains: [], hideUsername: false };
    formError = "";
    showPassword = false;
    formOpen = true;
  }

  function openEdit(item: BrowserCredential) {
    editing = item;
    form = { name: item.name, label: item.label, username: item.username, password: "", domainInput: "", domains: [...item.domains], hideUsername: item.hideUsername };
    formError = "";
    showPassword = false;
    formOpen = true;
  }

  function addDomain() {
    const parts = form.domainInput.split(/[\s,]+/).map((part) => part.trim()).filter(Boolean);
    for (const part of parts) {
      let host = part.toLowerCase();
      try { host = new URL(host.includes("://") ? host : "https://" + host).hostname; } catch { /* server validates */ }
      host = host.replace(/^www\./, "");
      if (host && !form.domains.includes(host)) form.domains = [...form.domains, host];
    }
    form.domainInput = "";
  }

  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (form.domainInput.trim()) addDomain();
    formError = "";
    if (!form.domains.length) { formError = "Isi minimal satu domain tempat akun ini boleh dipakai."; return; }
    if (!editing && !form.password) { formError = "Password wajib diisi."; return; }
    const payload: BrowserCredentialInput = {
      name: form.name || slug(form.label),
      label: form.label,
      username: form.username,
      domains: form.domains,
      hideUsername: form.hideUsername,
      ...(form.password ? { password: form.password } : {}),
    };
    saving = true;
    try {
      if (editing) {
        const updated = await credentialsApi.update(editing.id, payload);
        items = items.map((item) => (item.id === updated.id ? updated : item));
        toast.success("Akun diperbarui", updated.label || updated.name);
      } else {
        const created = await credentialsApi.create(payload);
        items = [...items, created].sort((a, b) => a.name.localeCompare(b.name));
        toast.success("Akun disimpan", created.label || created.name);
      }
      form.password = "";
      formOpen = false;
    } catch (reason) {
      formError = errorMessage(reason, "Gagal menyimpan akun");
    } finally {
      saving = false;
    }
  }

  async function confirmDelete() {
    const target = deleteTarget;
    deleteTarget = null;
    if (!target) return;
    try {
      await credentialsApi.remove(target.id);
      items = items.filter((item) => item.id !== target.id);
      toast.success("Akun dihapus", target.label || target.name);
    } catch (reason) {
      toast.error("Gagal menghapus akun", errorMessage(reason, ""));
    }
  }

  const masked = (username: string) => {
    const at = username.indexOf("@");
    if (at > 0) return username[0] + "***" + username.slice(at);
    return username.length <= 2 ? "***" : username[0] + "***" + username[username.length - 1];
  };
  const usedLabel = (iso: string | null) => (iso ? "Dipakai " + new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "Belum pernah dipakai");
</script>

<div class="space-y-4">
  <Panel title={t('Akun browser')} description={t('Akun yang bisa diisi Toolsmith extension ke halaman login. AI hanya melihat nama akunnya, tidak pernah password-nya.')}>
    {#snippet actions()}
      <Button variant="primary" size="sm" onclick={openAdd} disabled={!encryptionConfigured}><Plus size={14} /> {t('Tambah akun')}</Button>
    {/snippet}

    <div class="grid gap-3 border-b border-line px-4 py-3 text-xs text-fg-subtle sm:grid-cols-3">
      <div class="flex items-start gap-2"><Lock size={14} class="mt-0.5 shrink-0 text-accent-link" /><span>{t('Password disimpan terenkripsi di server Toolsmith dan tidak bisa dibaca kembali, termasuk dari Console.')}</span></div>
      <div class="flex items-start gap-2"><Globe size={14} class="mt-0.5 shrink-0 text-accent-link" /><span>{t('Hanya diisi di domain yang kamu izinkan, lewat HTTPS, dan hanya ke kolom password.')}</span></div>
      <div class="flex items-start gap-2"><ShieldCheck size={14} class="mt-0.5 shrink-0 text-accent-link" /><span>{t('AI memakai tool')} <code class="font-mono">browser_fill_credential</code> {t('dengan nama akun; extension yang mengetik.')}</span></div>
    </div>

    {#if !encryptionConfigured}
      <p class="border-b border-line bg-warning/5 px-4 py-2 text-sm text-warning" role="alert">{t('Enkripsi belum aktif di server ini:')} <code class="font-mono">security.encryption_key</code> {t('kosong atau kurang dari 32 karakter. Isi dengan')} <code class="font-mono">openssl rand -hex 32</code> {t('di config server, lalu restart.')}</p>
    {/if}
    {#if error}<p class="border-b border-line bg-danger/5 px-4 py-2 text-sm text-danger" role="alert">{t(error)}</p>{/if}

    {#if loading}
      <ListSkeleton rows={3} actions={2} label={t('Memuat akun')} />
    {:else if !items.length}
      <EmptyState icon={KeyRound} title={t('Belum ada akun')} description={t('Simpan akun situs yang sering dipakai, lalu minta AI login dengan menyebut nama akunnya.')}>
        <Button variant="primary" size="sm" onclick={openAdd} disabled={!encryptionConfigured}><Plus size={14} /> {t('Tambah akun')}</Button>
      </EmptyState>
    {:else}
      {#if items.length > 5}
        <div class="border-b border-line px-4 py-3"><SearchInput bind:value={search} placeholder={t('Cari akun atau domain…')} label={t('Cari akun')} /></div>
      {/if}
      <ul class="divide-y divide-line">
        {#each filtered as item (item.id)}
          <li class="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 transition-colors hover:bg-surface-hover/50">
            <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-hover text-fg-subtle"><KeyRound size={16} /></span>
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-sm font-medium text-fg">{item.label || item.name}</span>
                <code class="font-mono text-xs text-fg-faint">{item.name}</code>
                {#if item.hideUsername}<Badge tone="neutral">{t('Username disembunyikan')}</Badge>{/if}
              </div>
              <div class="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-subtle">
                {#if item.username}<span title={item.hideUsername ? t("AI melihat: ") + masked(item.username) : t("Terlihat oleh AI")}>{item.username}</span>{/if}
                <span class="flex flex-wrap gap-1">{#each item.domains as domain (domain)}<span class="rounded bg-surface-active px-1.5 py-0.5 font-mono text-[11px] text-fg-muted">{domain}</span>{/each}</span>
                <span class="text-fg-faint">{usedLabel(item.lastUsedAt)}</span>
              </div>
            </div>
            <div class="flex shrink-0 items-center gap-1">
              <IconButton label={t("Ubah ") + (item.label || item.name)} onclick={() => openEdit(item)}><Pencil size={15} /></IconButton>
              <IconButton label={t("Hapus ") + (item.label || item.name)} onclick={() => (deleteTarget = item)}><Trash2 size={15} /></IconButton>
            </div>
          </li>
        {/each}
      </ul>
    {/if}
  </Panel>
</div>

<Modal open={formOpen} title={editing ? t("Ubah akun") : t("Tambah akun")} description={t('Password tidak pernah ditampilkan lagi setelah disimpan.')} width="max-w-lg" onclose={() => (formOpen = false)}>
  <form class="space-y-4 p-4" onsubmit={save} autocomplete="off">
    <div class="grid gap-3 sm:grid-cols-2">
      <label class="block text-sm"><span class="mb-1.5 block font-medium text-fg-muted">{t('Label')}</span>
        <Input bind:value={form.label} placeholder={t('mis. Akun toko')} />
      </label>
      <label class="block text-sm"><span class="mb-1.5 block font-medium text-fg-muted">{t('Nama untuk AI')}</span>
        <Input bind:value={form.name} placeholder={slug(form.label) || "tokopedia-toko"} spellcheck={false} />
        <span class="mt-1 block text-xs text-fg-faint">{t('Huruf kecil, angka, titik, minus. Kosongkan untuk dibuat dari label.')}</span>
      </label>
    </div>

    <label class="block text-sm"><span class="mb-1.5 block font-medium text-fg-muted">{t('Username / email')} <span class="font-normal text-fg-faint">{t('(opsional)')}</span></span>
      <Input bind:value={form.username} autocomplete="off" spellcheck={false} placeholder={t('nama@example.com')} />
    </label>

    <div class="block text-sm">
      <label for="credential-password" class="mb-1.5 block font-medium text-fg-muted">{t('Password')} {#if editing}<span class="font-normal text-fg-faint">{t('(kosongkan untuk tetap memakai yang lama)')}</span>{/if}</label>
      <div class="flex items-center gap-1.5">
        <Input id="credential-password" bind:value={form.password} type={showPassword ? "text" : "password"} autocomplete="new-password" placeholder={editing ? "••••••••" : ""} class="flex-1" />
        <IconButton label={showPassword ? t("Sembunyikan password") : t("Tampilkan password")} onclick={() => (showPassword = !showPassword)}>{#if showPassword}<EyeOff size={15} />{:else}<Eye size={15} />{/if}</IconButton>
      </div>
    </div>

    <div class="block text-sm">
      <label for="credential-domain" class="mb-1.5 block font-medium text-fg-muted">{t('Domain yang diizinkan')}</label>
      <div class="flex gap-1.5">
        <Input id="credential-domain" bind:value={form.domainInput} placeholder={t('example.com')} spellcheck={false} class="flex-1"
          onkeydown={(event: KeyboardEvent) => { if (event.key === "Enter" || event.key === ",") { event.preventDefault(); addDomain(); } }} />
        <Button size="md" variant="secondary" onclick={addDomain} disabled={!form.domainInput.trim()}>{t('Tambah')}</Button>
      </div>
      {#if form.domains.length}
        <div class="mt-2 flex flex-wrap gap-1.5">
          {#each form.domains as domain (domain)}
            <span class="inline-flex items-center gap-1 rounded-md border border-line bg-surface-hover py-0.5 pl-2 pr-1 font-mono text-xs text-fg-muted">{domain}
              <button type="button" class="rounded p-0.5 text-fg-faint hover:bg-surface-active hover:text-fg" aria-label={t("Hapus ") + domain} onclick={() => (form.domains = form.domains.filter((item) => item !== domain))}><X size={12} /></button>
            </span>
          {/each}
        </div>
      {/if}
      <span class="mt-1 block text-xs text-fg-faint">{t('Subdomain ikut cocok:')} <code class="font-mono">tokopedia.com</code> {t('juga berlaku untuk')} <code class="font-mono">seller.tokopedia.com</code>.</span>
    </div>

    <div class="flex items-start justify-between gap-4 rounded-lg border border-line p-3">
      <div>
        <p class="text-sm font-medium text-fg">{t('Sembunyikan username dari AI')}</p>
        <p class="text-xs text-fg-subtle">{t('AI hanya melihat versi tersamar, mis.')} <code class="font-mono">{form.username ? masked(form.username) : t("b***@example.com")}</code>{t('. Username tetap diisi oleh extension.')}</p>
      </div>
      <Switch checked={form.hideUsername} label={t('Sembunyikan username dari AI')} onchange={(value) => (form.hideUsername = value)} />
    </div>

    {#if formError}<p class="rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-sm text-danger" role="alert">{t(formError)}</p>{/if}

    <div class="flex justify-end gap-2 border-t border-line pt-3">
      <Button variant="secondary" onclick={() => (formOpen = false)}>{t('Batal')}</Button>
      <Button variant="primary" type="submit" disabled={saving}>{saving ? t("Menyimpan…") : editing ? t("Simpan perubahan") : t("Simpan akun")}</Button>
    </div>
  </form>
</Modal>

<ConfirmDialog
  open={deleteTarget !== null}
  title={t('Hapus akun?')}
  description={deleteTarget ? `${deleteTarget.label || deleteTarget.name} akan dihapus dari server ini. AI tidak bisa memakainya lagi.` : ""}
  confirmLabel={t('Hapus')}
  destructive
  onconfirm={() => void confirmDelete()}
  oncancel={() => (deleteTarget = null)}
/>
