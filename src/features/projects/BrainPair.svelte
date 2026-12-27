<script lang="ts">
  import { Button, Modal } from "$lib/components/ui";
  import {
    brainApi,
    kinds,
    labels,
    listProjects,
    type BrainApi,
    type Kind,
    type Preview,
    type Pairing,
  } from "$lib/api/brain";
  import { instanceRegistry } from "$lib/stores/instances.svelte";
  import { errorMessage } from "$lib/api";
  import type { Instance } from "$lib/api/instances";
  import type { Project } from "$lib/types";

  let {
    api,
    instance,
    project,
    joining,
    close,
    paired,
  }: {
    api: BrainApi;
    instance: Instance;
    project: Project;
    joining: boolean;
    close: () => void;
    paired: () => void;
  } = $props();

  let categories = $state<Kind[]>([]);
  let hubId = $state("");
  let projectId = $state("");
  let choices = $state<Project[]>([]);
  let preview = $state<Preview>();
  let pairing: Pairing | undefined;
  let busy = $state(false);
  let error = $state("");
  const hub = $derived(instanceRegistry.items.find((i) => i.id === hubId));
  const source = $derived(choices.find((p) => p.id === projectId));
  const field = "mt-1.5 block h-9 w-full rounded-lg border border-line-field bg-field px-2 text-sm text-fg";

  async function selectHub(id: string) {
    hubId = id;
    projectId = "";
    choices = [];
    error = "";
    if (!id) return;
    busy = true;
    try {
      choices = (await listProjects(id)).projects;
      if (!choices.length) error = "Belum ada proyek di instance ini.";
    } catch (e) {
      error = errorMessage(e, "Gagal memuat proyek hub.");
    } finally {
      busy = false;
    }
  }

  async function inspect() {
    busy = true;
    error = "";
    try {
      if (joining) {
        const remote = brainApi(hubId, projectId);
        const status = await remote.status();
        if (status.mode !== "hub" || status.protocol !== 1 || !status.categories)
          throw new Error("Pilih proyek yang sudah menjadi hub Brain v1.");
        categories = status.categories;
        const { brain, invitation } = await remote.invite();
        pairing = { hubId, brain, invitation, categories };
      } else pairing = { categories };
      preview = await api.preview(pairing);
    } catch (e) {
      error = errorMessage(e, "Gagal meninjau proyek.");
    } finally {
      busy = false;
    }
  }

  async function confirm() {
    if (!pairing) return;
    busy = true;
    error = "";
    try {
      await api.pair(pairing);
      paired();
    } catch (e) {
      error = errorMessage(e, "Gagal menghubungkan proyek.") + " Tinjau ulang sebelum mencoba lagi.";
      preview = undefined;
    } finally {
      busy = false;
    }
  }
</script>

<Modal
  open
  title={joining ? "Hubungkan ke hub" : "Jadikan proyek ini hub"}
  onclose={() => {
    if (!busy) close();
  }}
>
  <div class="space-y-4 p-4 text-sm text-fg [overflow-wrap:anywhere]">
    <div>
      <strong>{instance.name} · {project.name}</strong>
      <p class="font-mono text-xs text-fg-subtle">{project.root}</p>
    </div>
    {#if preview}
      {#if hub && source}
        <div>
          <strong>Hub · {hub.name} · {source.name}</strong>
          <p class="font-mono text-xs text-fg-subtle">{source.root}</p>
        </div>
      {/if}
      <table class="w-full text-right">
        <thead class="text-fg-subtle">
          <tr>
            <th class="text-left">Kategori</th><th>Lokal</th>{#if preview.hub}<th>Hub</th>{/if}
          </tr>
        </thead>
        <tbody>
          {#each categories as kind}
            <tr class="border-t border-line">
              <td class="py-2 text-left">{labels[kind]}</td><td>
                {preview.local.counts[kind] ?? 0}
              </td>{#if preview.hub}<td>{preview.hub.counts[kind] ?? 0}</td>{/if}
            </tr>
          {/each}
        </tbody>
      </table>
      {#if categories.includes("summary")}
        <div class="grid gap-3 sm:grid-cols-2">
          {#each [preview.local, preview.hub] as snapshot, index}
            {#if snapshot}<div class="min-w-0">
                <strong>Ringkasan {index ? "hub" : "lokal"}</strong>
                <p class="mt-1 max-h-36 overflow-auto whitespace-pre-wrap text-fg-muted">
                  {snapshot.summary || "Kosong"}
                </p>
              </div>{/if}
          {/each}
        </div>
      {/if}
      {#if preview.local.blocked?.length}
        <div role="alert" class="text-danger">
          Periksa data sensitif atau referensi di luar proyek sebelum melanjutkan.
          {#each preview.local.blocked as item}<p class="font-mono text-xs">{item}</p>{/each}
        </div>
      {:else}
        <p class="text-fg-muted">
          {joining
            ? "Perubahan pada kategori ini akan disinkronkan dua arah. Versi yang berbeda bisa ditinjau di Konflik."
            : "Proyek yang terhubung nanti akan berbagi kategori di atas."}
        </p>
      {/if}
    {:else if joining}
      <label class="block">
        Instance hub
        <select class={field} value={hubId} disabled={busy} onchange={(e) => selectHub(e.currentTarget.value)}>
          <option value="">Pilih instance</option>
          {#each instanceRegistry.items.filter((i) => i.id !== instance.id) as i}<option value={i.id}>
              {i.name}
            </option>{/each}
        </select>
      </label>
      <label class="block">
        Proyek hub
        <select class={field} bind:value={projectId} disabled={busy || !choices.length}>
          <option value="">Pilih proyek</option>
          {#each choices as p}<option value={p.id}>{p.name} · {p.root}</option>{/each}
        </select>
      </label>
      <p class="text-xs text-fg-subtle">Tinjau untuk meminta undangan sekali pakai yang berlaku 10 menit.</p>
    {:else}
      <fieldset>
        <legend class="mb-2 font-medium">Kategori yang dibagikan</legend>
        {#each kinds as kind}
          <label class="flex items-center gap-2 py-1.5">
            <input type="checkbox" value={kind} bind:group={categories} disabled={busy} />{labels[kind]}
          </label>
        {/each}
      </fieldset>
    {/if}
    {#if error}<p role="alert" class="text-danger">{error}</p>{/if}
  </div>
  {#snippet footer()}
    <Button size="sm" disabled={busy} onclick={() => (preview ? (preview = undefined) : close())}>
      {preview ? "Kembali" : "Batal"}
    </Button>
    {#if preview}
      <Button size="sm" variant="primary" disabled={busy || !!preview.local.blocked?.length} onclick={confirm}>
        {joining ? "Hubungkan proyek" : "Aktifkan hub"}
      </Button>
    {:else}
      <Button
        size="sm"
        variant="primary"
        disabled={busy || (joining ? !projectId : !categories.length)}
        onclick={inspect}
      >
        {busy ? "Memuat…" : "Tinjau"}
      </Button>
    {/if}
  {/snippet}
</Modal>
