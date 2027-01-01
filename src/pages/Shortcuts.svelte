<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { onMount } from "svelte";
  import { Keyboard, Pencil, Plus, Trash2 } from "@lucide/svelte";
  import { Button, ConfirmDialog, EmptyState, IconButton, Input, ListSkeleton, Modal, Panel, SearchInput } from "$lib/components/ui";
  import { errorMessage, shortcutsApi } from "$lib/api";
  import { watchTopic } from "$lib/api/events";
  import { toast } from "$lib/stores/toast.svelte";
  import KeyChips from "$lib/components/domain/KeyChips.svelte";
  import ShortcutRecorder from "$lib/components/domain/ShortcutRecorder.svelte";
  import { splitShortcut } from "$lib/utils/shortcut-keys";
  import type { KeyboardShortcut } from "$lib/types";

  let items = $state<KeyboardShortcut[]>([]);
  let loading = $state(true);
  let error = $state("");
  let search = $state("");
  let formOpen = $state(false);
  let editing = $state<KeyboardShortcut | null>(null);
  let saving = $state(false);
  let formError = $state("");
  let form = $state({ name: "", keys: "" });
  let deleteTarget = $state<KeyboardShortcut | null>(null);

  const filtered = $derived.by(() => {
    const query = search.trim().toLowerCase();
    return query ? items.filter((item) => `${item.name} ${item.keys}`.toLowerCase().includes(query)) : items;
  });

  async function load() {
    error = "";
    try {
      items = await shortcutsApi.list();
    } catch (reason) {
      error = errorMessage(reason, "Gagal memuat shortcut");
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    const stop = watchTopic<{ shortcuts: KeyboardShortcut[] }>("/api/shortcuts", {
      onData: (data) => { items = data.shortcuts; error = ""; loading = false; },
      onError: (reason) => { error = reason.message || "Gagal memuat shortcut"; loading = false; },
      fallback: async () => ({ shortcuts: await shortcutsApi.list() }),
      every: 5_000,
    });
    const onInstanceChange = () => { loading = true; items = []; formOpen = false; deleteTarget = null; };
    window.addEventListener("toolsmith-console:instance-change", onInstanceChange);
    return () => {
      stop();
      window.removeEventListener("toolsmith-console:instance-change", onInstanceChange);
    };
  });

  function openForm(item: KeyboardShortcut | null) {
    editing = item;
    form = { name: item?.name ?? "", keys: item?.keys ?? "" };
    formError = "";
    formOpen = true;
  }

  async function save(event: SubmitEvent) {
    event.preventDefault();
    formError = "";
    if (!splitShortcut(form.keys).key) { formError = "Rekam kombinasi tombol dulu."; return; }
    saving = true;
    try {
      if (editing) await shortcutsApi.update(editing.id, form);
      else await shortcutsApi.create(form);
      toast.success(t("Shortcut disimpan"), form.name);
      formOpen = false;
      await load();
    } catch (reason) {
      formError = errorMessage(reason, "Gagal menyimpan shortcut");
    } finally {
      saving = false;
    }
  }

  async function remove() {
    const target = deleteTarget;
    deleteTarget = null;
    if (!target) return;
    try {
      await shortcutsApi.remove(target.id);
      toast.success(t("Shortcut dihapus"), target.name);
      await load();
    } catch (reason) {
      toast.error(t("Gagal menghapus shortcut"), errorMessage(reason, ""));
    }
  }
</script>

<div class="space-y-4">
  <Panel title={t('Shortcut')} description={t('Kombinasi tombol bernama yang bisa dijalankan agent di desktop komputer ini.')}>
    {#snippet actions()}
      <Button variant="primary" size="sm" onclick={() => openForm(null)}><Plus size={14} /> {t('Tambah shortcut')}</Button>
    {/snippet}

    {#if error}<p class="border-b border-line bg-danger/5 px-4 py-2 text-sm text-danger" role="alert">{t(error)}</p>{/if}

    {#if loading}
      <ListSkeleton rows={3} actions={2} label={t('Memuat shortcut')} />
    {:else if !items.length && !error}
      <EmptyState icon={Keyboard} title={t('Belum ada shortcut')} description={t('Contoh: nama "buka terminal" dengan tombol super+enter.')}>
        <Button variant="primary" size="sm" onclick={() => openForm(null)}><Plus size={14} /> {t('Tambah shortcut')}</Button>
      </EmptyState>
    {:else}
      {#if items.length > 5}
        <div class="border-b border-line px-4 py-3"><SearchInput bind:value={search} placeholder={t('Cari shortcut…')} label={t('Cari shortcut')} /></div>
      {/if}
      <ul class="divide-y divide-line">
        {#each filtered as item (item.id)}
          <li class="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 transition-colors hover:bg-surface-hover/50">
            <span class="min-w-0 flex-1 truncate text-sm font-medium text-fg">{item.name}</span>
            <KeyChips value={item.keys} />
            <div class="flex shrink-0 items-center gap-1">
              <IconButton label={t("Ubah ") + item.name} onclick={() => openForm(item)}><Pencil size={15} /></IconButton>
              <IconButton label={t("Hapus ") + item.name} onclick={() => (deleteTarget = item)}><Trash2 size={15} /></IconButton>
            </div>
          </li>
        {/each}
      </ul>
    {/if}
  </Panel>
</div>

<Modal open={formOpen} title={editing ? t("Ubah shortcut") : t("Tambah shortcut")} width="max-w-lg" autofocus onclose={() => (formOpen = false)}>
  <form class="space-y-4 p-4" onsubmit={save} autocomplete="off">
    <label class="block text-sm"><span class="mb-1.5 block font-medium text-fg-muted">{t('Nama')}</span>
      <Input bind:value={form.name} maxlength={64} required placeholder={t('mis. buka terminal')} />
    </label>
    <div class="block text-sm"><span class="mb-1.5 block font-medium text-fg-muted">{t('Kombinasi tombol')}</span>
      <ShortcutRecorder bind:value={form.keys} />
    </div>

    {#if formError}<p class="rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-sm text-danger" role="alert">{t(formError)}</p>{/if}

    <div class="flex justify-end gap-2 border-t border-line pt-3">
      <Button variant="secondary" onclick={() => (formOpen = false)}>{t('Batal')}</Button>
      <Button variant="primary" type="submit" disabled={saving}>{saving ? t("Menyimpan…") : t("Simpan")}</Button>
    </div>
  </form>
</Modal>

<ConfirmDialog
  open={deleteTarget !== null}
  title={t('Hapus shortcut?')}
  description={deleteTarget ? `${deleteTarget.name} (${deleteTarget.keys})` : ""}
  confirmLabel={t('Hapus')}
  destructive
  onconfirm={() => void remove()}
  oncancel={() => (deleteTarget = null)}
/>
