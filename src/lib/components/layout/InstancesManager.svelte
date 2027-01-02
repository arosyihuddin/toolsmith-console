<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { Activity, Check, CircleAlert, EllipsisVertical, Pencil, Plus, Server, Trash2, X, ArrowLeftRight } from "@lucide/svelte";
  import { ConfirmDialog, Menu, MenuItem, MenuSeparator } from "$lib/components/ui";
  import InstanceDialog from "./InstanceDialog.svelte";
  import { instancesApi, type Instance, type InstanceStatus } from "$lib/api/instances";
  import { instanceRegistry } from "$lib/stores/instances.svelte";
  import { toast } from "$lib/stores/toast.svelte";

  interface Props { onenter: () => void; }
  let { onenter }: Props = $props();
  const instances = $derived(instanceRegistry.items);
  let loading = $state(true), showForm = $state(false);
  let editing = $state<Instance | null>(null);
  let error = $state("");
  let checking = $state<string | null>(null), deleting = $state<string | null>(null);
  let pendingDelete = $state<Instance | null>(null);

  $effect(() => { void load(); });
  async function load() {
    loading = true; error = "";
    try {
      await instanceRegistry.load();
      await instanceRegistry.checkAllHealth();
    } catch (e) { error = e instanceof Error ? e.message : "Unable to load instances"; }
    finally { loading = false; }
  }
  function openCreate() { editing = null; showForm = true; }
  function openEdit(instance: Instance) { editing = instance; showForm = true; }
  async function saved(instance: Instance, created: boolean) {
    const hadActiveInstance = Boolean(instanceRegistry.activeId);
    showForm = false; editing = null;
    await load();
    toast.success(created ? "Server terhubung" : "Server disimpan", instance.name);
    if (created && !hadActiveInstance && instanceRegistry.active) onenter();
  }

  async function check(instance: Instance) {
    checking = instance.id; error = "";
    try {
      const result = await instanceRegistry.checkHealth(instance.id);
      if (result.status === "online") toast.success(instance.name + " is online", result.latencyMs + " ms");
      else toast.info(instance.name + " is offline", result.error ?? "Health check failed");
    } catch (e) {
      error = e instanceof Error ? e.message : "Health check failed";
      toast.error("Health check failed", error);
    } finally { checking = null; }
  }
  function remove(instance: Instance) {
    pendingDelete = instance;
  }
  async function confirmRemove() {
    const instance = pendingDelete;
    if (!instance) return;
    pendingDelete = null;
    deleting = instance.id; error = "";
    try {
      await instancesApi.remove(instance.id);
      await load();
      toast.success("Instance removed", instance.name + " was removed from this control plane.");
    } catch (e) {
      error = e instanceof Error ? e.message : "Unable to remove instance";
      toast.error("Could not remove instance", error);
    } finally { deleting = null; }
  }
  function statusClass(status: InstanceStatus) {
    if (status === "online") return "bg-emerald-500";
    if (status === "offline") return "bg-red-500";
    if (status === "degraded") return "bg-amber-500";
    return "bg-fg-faint";
  }
  function enter(instance: Instance) {
    instanceRegistry.setActive(instance.id);
    onenter();
  }
</script>

<div class="space-y-3">
  <div class="flex items-center justify-between gap-3">
    <div><h4 class="text-sm font-semibold">{t('Instances')}</h4><p class="mt-1 text-xs text-fg-subtle">{t('Pilih server aktif atau kelola daftar server.')}</p></div>
    <button type="button" class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-accent px-2.5 text-xs font-medium text-white hover:opacity-90" onclick={openCreate}><Plus size={13}/> {t('Add')}</button>
  </div>

  {#if error}<div role="alert" class="flex items-start gap-2 rounded-md border border-red-500/30 bg-red-500/5 p-2.5 text-xs text-red-500"><CircleAlert size={14} class="mt-0.5 shrink-0"/><span class="min-w-0 flex-1">{t(error)}</span><button aria-label={t('Dismiss error')} onclick={() => (error = "")}><X size={13}/></button></div>{/if}

  <div class="divide-y divide-line rounded-lg border border-line">
    {#if loading && instances.length === 0}
      <div class="space-y-2 p-3">{#each [1,2,3] as n (n)}<div class="h-12 animate-pulse rounded-md bg-surface-hover"></div>{/each}</div>
    {:else if instances.length === 0}
      <div class="px-4 py-8 text-center"><Server size={21} class="mx-auto mb-2 text-fg-faint"/><p class="text-sm font-medium">{t('Belum ada instance')}</p><p class="mt-1 text-xs text-fg-subtle">{t('Tambahkan server Toolsmith untuk mulai.')}</p><button type="button" class="mt-3 inline-flex h-8 items-center gap-1.5 rounded-md border border-line px-2.5 text-xs hover:bg-surface-hover" onclick={openCreate}><Plus size={13}/> {t('Add instance')}</button></div>
    {:else}
      {#each instances as instance (instance.id)}
        <article class="flex items-center gap-2.5 p-3">
          <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-surface-hover"><Server size={15} class="text-fg-subtle"/></span>
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-1.5"><p class="truncate text-sm font-medium">{instance.name}</p><span class="inline-flex items-center gap-1 text-[11px] capitalize text-fg-subtle"><span class={["h-1.5 w-1.5 rounded-full", statusClass(instance.status)]}></span>{instance.status}</span></div>
            <p class="mt-0.5 truncate text-xs text-fg-faint">{instance.baseUrl}</p>
            <p class="mt-0.5 text-[11px] text-fg-faint">{instance.lastSeenAt ? t("Last checked ") + new Date(instance.lastSeenAt).toLocaleString() : t("Not checked yet")}</p>
          </div>
          <div class="flex shrink-0 items-center gap-2">
            {#if instanceRegistry.activeId === instance.id}
              <span class="inline-flex h-7 items-center gap-1 rounded-md border border-line bg-surface-hover px-2 text-xs font-medium text-accent-link"><Check size={12}/> {t('Active')}</span>
            {/if}
            <Menu align="right" placement="bottom" width="w-44">
              {#snippet trigger({ toggle, open })}
                <button type="button" class="flex h-8 w-8 items-center justify-center rounded-md border border-line text-fg-subtle hover:bg-surface-hover" onclick={toggle} aria-label={t("Actions for ") + instance.name} title={t('Instance actions')} aria-expanded={open}><EllipsisVertical size={16}/></button>
              {/snippet}
              {#snippet children({ close })}
                {#if instanceRegistry.activeId !== instance.id}
                  <MenuItem onclick={() => { close(); enter(instance); }}><ArrowLeftRight size={14}/> {t('Use instance')}</MenuItem>
                {/if}
                <MenuItem onclick={() => { close(); openEdit(instance); }}><Pencil size={14}/> {t('Edit instance')}</MenuItem>
                <MenuItem onclick={() => { close(); void check(instance); }} disabled={checking === instance.id}><Activity size={14}/>{checking === instance.id ? t("Checking health…") : t("Check health")}</MenuItem>
                <MenuSeparator />
                <MenuItem tone="danger" onclick={() => { close(); void remove(instance); }} disabled={deleting === instance.id}><Trash2 size={14}/>{deleting === instance.id ? t("Removing…") : t("Remove instance")}</MenuItem>
              {/snippet}
            </Menu>
          </div>
        </article>
      {/each}
    {/if}
  </div>
  <p class="text-[11px] leading-relaxed text-fg-faint">{t('Health check menguji endpoint runtime. Token disimpan di server dan tidak ditampilkan kembali.')}</p>
</div>

<InstanceDialog open={showForm} instance={editing} onclose={() => { showForm = false; editing = null; }} onsaved={saved} />
<ConfirmDialog open={Boolean(pendingDelete)} title={t('Remove instance?')} description={pendingDelete ? t('Remove "{name}" from this control plane? The remote server will not be changed.', { name: pendingDelete.name }) : t('This instance will be removed from this control plane.')} confirmLabel={t('Remove instance')} destructive onconfirm={confirmRemove} oncancel={() => (pendingDelete = null)} />
