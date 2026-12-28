<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { Button, Modal } from "$lib/components/ui";
  import { labels, type Conflict, type Revision, type Value } from "$lib/api/brain";
  import { errorMessage } from "$lib/api";
  let { items, resolve }: { items: Conflict[]; resolve: (item: Conflict, value: Value | null) => Promise<void> } =
    $props();
  let selected = $state<Conflict>();
  let draft = $state<Value | null>(null);
  let choice = $state("");
  let error = $state("");
  let saving = $state(false);
  const field = "w-full rounded-lg border border-line-field bg-field px-3 py-2 text-sm text-fg";
  function choose(revision: Revision) {
    choice = revision.revision;
    draft = $state.snapshot(revision.value);
    error = "";
  }
  function show(value: Value | null) {
    if (!value) return "Dihapus";
    if (value.kind === "todo") return value.title + " · " + value.status + " · urutan " + value.position;
    if (value.kind === "handoff")
      return [
        value.summary,
        ...value.done.map((t) => "Selesai · " + t),
        ...value.next.map((t) => "Lanjut · " + t),
        ...value.files.map((f) => "File · " + f),
        value.pinned ? "Disematkan" : "",
      ]
        .filter(Boolean)
        .join("\n");
    return value.text;
  }
  async function save() {
    if (!selected || !choice) return;
    saving = true;
    try {
      await resolve(selected, draft);
      selected = undefined;
    } catch (e) {
      error = errorMessage(e, "Gagal menyimpan resolusi.");
    } finally {
      saving = false;
    }
  }
</script>

{#each items as item (item.item)}
  <div class="flex items-center gap-2 border-b border-line py-3">
    <div class="min-w-0 flex-1">
      <strong>{labels[item.tips[0].kind]}</strong> {t('· {v0} versi', { v0: item.tips.length })}
      <div class="truncate text-fg-muted">{show(item.tips[0].value)}</div>
    </div>
    <Button
      size="sm"
      onclick={() => {
        selected = item;
        choice = "";
        error = "";
      }}
    >
      {t('Bandingkan')}
    </Button>
  </div>
{/each}
{#if selected}
  <Modal
    open
    title={t("Konflik · ") + labels[selected.tips[0].kind]}
    width="max-w-3xl"
    onclose={() => {
      if (!saving) selected = undefined;
    }}
  >
    <div class="space-y-4 p-4 text-sm text-fg [overflow-wrap:anywhere]">
      <div>
        <strong>{t('Versi dasar')}</strong>
        <p class="mt-1 max-h-32 overflow-auto whitespace-pre-wrap text-fg-muted">
          {selected.base ? show(selected.base.value) : t("Belum ada versi bersama")}
        </p>
      </div>
      <fieldset>
        <legend class="mb-2 font-medium">{t('Pilih versi untuk dipakai atau disunting')}</legend>
        <div class="grid gap-2 sm:grid-cols-2">
          {#each selected.tips as tip}
            <label
              class={[
                "min-w-0 cursor-pointer rounded-lg border p-3",
                choice === tip.revision ? "border-accent bg-surface-active" : "border-line",
              ]}
            >
              <span class="flex items-center gap-2 font-medium">
                <input
                  type="radio"
                  name="revision"
                  checked={choice === tip.revision}
                  onchange={() => choose(tip)}
                />{tip.author}
              </span>
              <span class="block text-xs text-fg-subtle">
                {tip.origin.slice(0, 8)} · {new Date(tip.at).toLocaleString(t("id-ID"))}
              </span>
              <span class="mt-2 block max-h-48 overflow-auto whitespace-pre-wrap">{show(tip.value)}</span>
            </label>
          {/each}
        </div>
      </fieldset>
      {#if choice}
        {#if !draft}<p class="text-danger">{t('Item akan dihapus di semua replika.')}</p>
        {:else if draft.kind === "todo"}
          <label>{t('Judul')}<input class={field} bind:value={draft.title} maxlength="500" /></label>
          <label>
            {t('Status')}<select class={field} bind:value={draft.status}>
              <option value="pending">{t('Terbuka')}</option><option value="in_progress">{t('Dikerjakan')}</option><option
                value="completed"
              >
                {t('Selesai')}
              </option>
            </select>
          </label>
          <label>{t('Urutan')}<input type="number" class={field} bind:value={draft.position} /></label>
        {:else if draft.kind === "handoff"}
          <label>{t('Ringkasan')}<textarea class={field} bind:value={draft.summary} maxlength="8000"></textarea></label>
          {#each ["done", "next", "files"] as key, i}
            {@const fieldName = key as "done" | "next" | "files"}
            <label>
              {t('{v0} · satu per baris', { v0: [t("Selesai"), t("Lanjut"), t("File")][i] })}<textarea
                class={field}
                value={draft[fieldName].join("\n")}
                onchange={(e) => {
                  if (draft?.kind === "handoff") draft[fieldName] = e.currentTarget.value.split("\n").filter(Boolean);
                }}></textarea>
            </label>
          {/each}
          <label><input type="checkbox" bind:checked={draft.pinned} /> {t('Sematkan')}</label>
        {:else}
          <label>
            {t('Hasil akhir')}<textarea
              class={field}
              rows="5"
              bind:value={draft.text}
              maxlength={draft.kind === "summary" ? 40000 : 8000}></textarea>
          </label>
        {/if}
      {/if}
      {#if error}<p role="alert" class="text-danger">{t(error)}</p>{/if}
    </div>
    {#snippet footer()}
      <Button size="sm" disabled={saving} onclick={() => (selected = undefined)}>{t('Batal')}</Button>
      <Button size="sm" variant={choice && !draft ? "danger" : "primary"} disabled={!choice || saving} onclick={save}>
        {choice && !draft ? t("Hapus item") : t("Simpan resolusi")}
      </Button>
    {/snippet}
  </Modal>
{/if}
