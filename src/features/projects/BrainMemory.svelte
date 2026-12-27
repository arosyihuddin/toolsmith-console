<script lang="ts">
  import { Button, Modal, SearchInput } from "$lib/components/ui";
  import { Plus, History } from "@lucide/svelte";
  import { labels, type BrainApi, type Memory, type Revision } from "$lib/api/brain";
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
    text = item?.content ?? "";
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
  <h3 class="font-semibold">Memori proyek</h3>
  <Button size="sm" variant="primary" onclick={() => open()}><Plus size={14} />Tambah memori</Button>
</div>
<SearchInput label="Cari memori" bind:value={query} placeholder="Cari keputusan dan pengetahuan" />
{#if failure}<p class="text-danger" role="alert">{failure}</p>
{:else if !items}<p>Memuat memori…</p>
{:else if !items.length}
  <p class="py-5 text-center text-fg-subtle">
    {query ? "Memori tidak ditemukan." : "Simpan keputusan atau pengetahuan agar agent bisa melanjutkan pekerjaan."}
  </p>
{:else}
  <ul class="divide-y divide-line">
    {#each items as item (item.id)}
      <li class="flex items-start gap-2 py-3">
        <button class="min-w-0 flex-1 text-left hover:underline" onclick={() => open(item, "edit")}>
          <span class="text-xs text-fg-subtle">{labels[item.kind]} · {item.author} · {timeAgo(item.updated)}</span>
          <span class="mt-1 line-clamp-3 whitespace-pre-wrap">{item.content}</span>
        </button>
        <Button size="sm" variant="ghost" aria-label="Riwayat memori" onclick={() => open(item, "history")}>
          <History size={15} />
        </Button>
      </li>
    {/each}
  </ul>
  {#if items.length === 20}<p class="text-xs text-fg-subtle">
      20 hasil terbaru. Persempit pencarian untuk melihat memori lainnya.
    </p>{/if}
{/if}

{#if editor}
  <Modal
    open
    title={{ new: "Tambah memori", edit: "Sunting memori", delete: "Hapus memori?", history: "Riwayat memori" }[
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
            Sumber<select
              class={field}
              onchange={(e) => current && loadHistory(current, e.currentTarget.value || undefined)}
            >
              <option value="">Aktif</option>
              {#each archives as archive}<option value={archive.brain}>
                  Arsip · {archive.brain.slice(0, 8)}
                </option>{/each}
            </select>
          </label>
        {/if}
        {#each history as event}
          <div class="border-b border-line pb-3">
            <p class="text-xs text-fg-subtle">{event.author} · {new Date(event.at).toLocaleString("id-ID")}</p>
            <p class="whitespace-pre-wrap">{event.value && "text" in event.value ? event.value.text : "Dihapus"}</p>
          </div>
        {:else}<p>Tidak ada revisi.</p>{/each}
      {:else if editor === "delete"}
        <p>Penghapusan akan diteruskan ke replika yang berbagi kategori ini.</p>
        <p class="line-clamp-3">{current?.content}</p>
      {:else}
        <label class="block">
          Kategori<select class={field} disabled={!!current} bind:value={kind}>
            <option value="decision">Keputusan</option><option value="knowledge">Pengetahuan</option>
          </select>
        </label>
        <label class="block">
          Isi memori<textarea class={field} rows="7" bind:value={text} maxlength="8000"></textarea>
        </label>
      {/if}
      {#if error}<p role="alert" class="text-danger">{error}</p>{/if}
    </div>
    {#snippet footer()}
      {#if editor === "edit"}<Button
          variant="danger"
          class="mr-auto"
          size="sm"
          disabled={saving}
          onclick={() => (editor = "delete")}
        >
          Hapus
        </Button>{/if}
      <Button size="sm" disabled={saving} onclick={() => (editor = undefined)}>
        {editor === "history" ? "Tutup" : "Batal"}
      </Button>
      {#if editor !== "history"}<Button
          size="sm"
          variant={editor === "delete" ? "danger" : "primary"}
          disabled={saving || (editor !== "delete" && !text.trim())}
          onclick={save}
        >
          {editor === "delete" ? "Hapus memori" : "Simpan"}
        </Button>{/if}
    {/snippet}
  </Modal>
{/if}
