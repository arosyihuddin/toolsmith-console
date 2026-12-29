<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { Button, ListSkeleton, Modal, SearchInput } from "$lib/components/ui";
  import { Plus, History } from "@lucide/svelte";
  import { labels, memoryParts, memoryStatusLabels, snippetParts, type BrainApi, type Memory, type MemoryStatus, type Revision } from "$lib/api/brain";
  import { errorMessage } from "$lib/api";
  import { timeAgo } from "./agents";
  let { api, version, changed }: { api: BrainApi; version: number; changed: () => void } = $props();
  let query = $state("");
  let items = $state<Memory[]>();
  let failure = $state("");
  let editor = $state<"new" | "edit" | "delete" | "history">();
  let current = $state<Memory>();
  let kind = $state<Memory["kind"]>("decision");
  let text = $state("");
  let title = $state("");
  let status = $state<MemoryStatus>("active");
  let history = $state<Revision[]>([]);
  let archives = $state<{ brain: string; total: number }[]>([]);
  let error = $state("");
  let saving = $state(false);
  let sequence = 0;

  $effect(() => {
    const term = query.trim();
    const refresh = version;
    let active = true;
    const timer = setTimeout(
      async () => {
        try {
          const result = await api.memories(term);
          if (active) {
            items = result;
            failure = "";
          }
        } catch (e) {
          if (active) failure = errorMessage(e, "Gagal memuat memori.");
        }
      },
      term && refresh ? 250 : 0,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  });

  async function loadHistory(item: Memory, archive?: string) {
    const id = ++sequence;
    history = [];
    error = "";
    try {
      const data = await api.history(item.kind, item.id, archive);
      if (id === sequence) history = data.events.reverse();
    } catch (e) {
      if (id === sequence) error = errorMessage(e, "Gagal memuat riwayat.");
    }
  }

  async function open(item?: Memory, mode: "new" | "edit" | "history" = "new") {
    current = item;
    kind = item?.kind ?? "decision";
    const parts = item ? memoryParts(item) : undefined;
    text = parts?.body ?? "";
    title = parts?.title ?? "";
    status = parts?.status ?? "active";
    error = "";
    editor = mode;
    if (item && mode === "history") {
      archives = [];
      void loadHistory(item);
      try {
        archives = await api.archives();
      } catch (e) {
        error = errorMessage(e, "Arsip tidak tersedia.");
      }
    }
  }
  async function save() {
    saving = true;
    error = "";
    try {
      await api.memory({
        kind,
        text: editor === "delete" ? null : text.trim(),
        ...(editor === "delete" ? {} : { title: title.trim() || undefined, status }),
        id: current?.id,
        revision: current?.revision,
      });
      editor = undefined;
      query = "";
      changed();
    } catch (e) {
      error = errorMessage(e, "Memori gagal disimpan.");
    } finally {
      saving = false;
    }
  }
  const field = "mt-1 block w-full rounded-lg border border-line-field bg-field p-2 text-sm text-fg";
</script>

<div class="flex flex-wrap items-center justify-between gap-2">
  <h3 class="font-semibold">{t('Memori proyek')}</h3>
  <Button size="sm" variant="primary" onclick={() => open()}><Plus size={14} />{t('Tambah memori')}</Button>
</div>
<SearchInput label={t('Cari memori')} bind:value={query} placeholder={t('Cari keputusan dan pengetahuan')} />
{#if failure}<p class="text-danger" role="alert">{failure}</p>
{:else if !items}<ListSkeleton rows={3} leading={false} class="[&>div]:px-0 [&>div]:py-3" label={t('Memuat memori')} />
{:else if !items.length}
  <p class="py-5 text-center text-fg-subtle">
    {query ? t("Memori tidak ditemukan.") : t("Simpan keputusan atau pengetahuan agar agent bisa melanjutkan pekerjaan.")}
  </p>
{:else}
  <ul class="divide-y divide-line">
    {#each items as item (item.id)}
      {@const parts = memoryParts(item)}
      <li class="flex items-start gap-2 py-3">
        <button class="group min-w-0 flex-1 text-left" class:opacity-60={parts.status !== "active"} onclick={() => open(item, "edit")}>
          <span class="flex flex-wrap items-baseline gap-x-2">
            <span class="font-medium text-fg group-hover:underline">{parts.title}</span>
            {#if parts.status !== "active"}<span class="rounded border border-line px-1.5 text-xs text-fg-subtle">{t(memoryStatusLabels[parts.status])}</span>{/if}
          </span>
          <span class="mt-0.5 block text-xs text-fg-subtle">{t(labels[item.kind])} · {item.author} · {timeAgo(item.updated)}</span>
          {#if item.snippet}
            <span class="mt-1 block line-clamp-2 text-fg-muted">{#each snippetParts(item.snippet) as piece}{#if piece.mark}<mark class="rounded-sm bg-accent/20 text-fg">{piece.text}</mark>{:else}{piece.text}{/if}{/each}</span>
          {:else if parts.body !== parts.title}
            <span class="mt-1 block line-clamp-2 whitespace-pre-wrap text-fg-muted">{parts.body}</span>
          {/if}
        </button>
        <Button size="sm" variant="ghost" aria-label={t('Riwayat memori')} onclick={() => open(item, "history")}>
          <History size={15} />
        </Button>
      </li>
    {/each}
  </ul>
  {#if items.length === 20}<p class="text-xs text-fg-subtle">
      {t('20 hasil terbaru. Persempit pencarian untuk melihat memori lainnya.')}
    </p>{/if}
{/if}

{#if editor}
  <Modal
    open
    title={{ new: t("Tambah memori"), edit: t("Sunting memori"), delete: t("Hapus memori?"), history: t("Riwayat memori") }[
      editor
    ]}
    onclose={() => {
      if (!saving) editor = undefined;
    }}
  >
    <div class="space-y-3 p-4 text-sm text-fg [overflow-wrap:anywhere]">
      {#if editor === "history"}
        {#if archives.length}
          <label>
            {t('Sumber')}<select
              class={field}
              onchange={(e) => current && loadHistory(current, e.currentTarget.value || undefined)}
            >
              <option value="">{t('Aktif')}</option>
              {#each archives as archive}<option value={archive.brain}>
                  {t('Arsip · {v0}', { v0: archive.brain.slice(0, 8) })}
                </option>{/each}
            </select>
          </label>
        {/if}
        {#each history as event}
          <div class="border-b border-line pb-3">
            <p class="text-xs text-fg-subtle">{event.author} · {new Date(event.at).toLocaleString(t("id-ID"))}</p>
            <p class="whitespace-pre-wrap">{event.value && "text" in event.value ? event.value.text : t("Dihapus")}</p>
          </div>
        {:else}<p>{t('Tidak ada revisi.')}</p>{/each}
      {:else if editor === "delete"}
        <p>{t('Penghapusan akan diteruskan ke replika yang berbagi kategori ini.')}</p>
        <p class="line-clamp-3">{current ? memoryParts(current).title : ""}</p>
      {:else}
        <label class="block">
          {t('Kategori')}<select class={field} disabled={!!current} bind:value={kind}>
            <option value="decision">{t('Keputusan')}</option><option value="knowledge">{t('Pengetahuan')}</option>
          </select>
        </label>
        <label class="block">
          {t('Judul')}<input class={field} bind:value={title} maxlength="200" placeholder={t('Satu baris, mis. "Sinkronisasi Brain berbasis event"')} />
        </label>
        {#if current}
          <label class="block">
            {t('Status')}<select class={field} bind:value={status}>
              {#each Object.entries(memoryStatusLabels) as [value, label]}<option {value}>{t(label)}</option>{/each}
            </select>
            <span class="mt-1 block text-xs text-fg-subtle">{t('Entri usang atau digantikan tidak tampil di daftar isi yang dibaca agent.')}</span>
          </label>
        {/if}
        <label class="block">
          {t('Isi memori')}<textarea class={field} rows="7" bind:value={text} maxlength="7600"></textarea>
        </label>
      {/if}
      {#if error}<p role="alert" class="text-danger">{t(error)}</p>{/if}
    </div>
    {#snippet footer()}
      {#if editor === "edit"}<Button
          variant="danger"
          class="mr-auto"
          size="sm"
          disabled={saving}
          onclick={() => (editor = "delete")}
        >
          {t('Hapus')}
        </Button>{/if}
      <Button size="sm" disabled={saving} onclick={() => (editor = undefined)}>
        {editor === "history" ? t("Tutup") : t("Batal")}
      </Button>
      {#if editor !== "history"}<Button
          size="sm"
          variant={editor === "delete" ? "danger" : "primary"}
          disabled={saving || (editor !== "delete" && !text.trim())}
          onclick={save}
        >
          {editor === "delete" ? t("Hapus memori") : t("Simpan")}
        </Button>{/if}
    {/snippet}
  </Modal>
{/if}
