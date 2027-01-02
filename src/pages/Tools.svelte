<script lang="ts">
  import { t } from '$lib/i18n/index.svelte';
  import { onMount } from "svelte";
  import { ChevronDown, Folder, Wrench } from "@lucide/svelte";
  import { ConfirmDialog, EmptyState, Modal, OptionDropdown, Panel, SearchInput, ListSkeleton, Switch } from '$lib/components/ui';
  import MarkdownContent from "$lib/components/MarkdownContent.svelte";
  import { tools } from "$lib/stores/tools.svelte";
  import type {
    RiskLevel,
    Tool,
    ToolCustomRule,
    ToolPermission,
    ToolPermissionSection,
  } from "$lib/types";
  import {
    CustomRuleBuilder,
    ToolListSkeleton,
    ToolRow,
  } from "$features/tools";
  import type { ToolInputField } from "$lib/types";
  import RiskBadge from "$lib/components/domain/RiskBadge.svelte";
  import {
    riskOptions,
    toolCategories,
    otherToolCategory,
    toolPermissionSections as sections,
  } from "$lib/data/tools";
  import { rootCommandsApi, type RootCommandConfig } from "$lib/api";
  type RiskFilter = "all" | RiskLevel;
  let search = $state("");
  let risk = $state<RiskFilter>("all");
  let selectedName = $state<string | null>(null);
  type CustomRuleTarget =
    | { kind: "tool"; tool: Tool }
    | { kind: "section"; section: ToolPermissionSection }
    | null;
  let customRuleTarget = $state(null as CustomRuleTarget);
  const defaultCustomRule: ToolCustomRule = {
    version: 1,
    match: "all",
    conditions: [],
    action: "require_approval",
    fallbackAction: "require_approval",
  };
  const customRuleInitial = $derived.by(() => {
    const target = customRuleTarget;
    if (target?.kind === "tool") return target.tool.customRule;
    if (target?.kind === "section")
      return (
        tools.items.find((tool) => tool.section === target.section)
          ?.sectionCustomRule ?? defaultCustomRule
      );
    return defaultCustomRule;
  });
  const customRuleTitle = $derived.by(() => {
    const target = customRuleTarget;
    if (target?.kind === "tool") return "Aturan kustom: " + target.tool.name;
    if (target?.kind === "section")
      return (
        "Aturan kustom: " +
        (sections.find((section) => section.id === target.section)?.label ??
          "bagian")
      );
    return "Aturan kustom";
  });
  // Known categories plus a catch-all, so a tool the server adds in a
  // category this Console does not know yet still shows up.
  const knownCategoryIds = new Set<string>([
    ...toolCategories.map((category) => category.id),
    "upstream", // listed on the Upstream MCP page
  ]);
  const categories = [...toolCategories, otherToolCategory];
  let expandedCategories = $state<string[]>(
    categories.map((category) => category.id),
  );
  let rootConfig = $state<RootCommandConfig | null>(null);
  let rootRules = $state<
    { command: string; argsText: string; enabled: boolean }[]
  >([]);
  let rootLoading = $state(false);
  let rootSaving = $state(false);
  let rootError = $state("");
  let rootSaved = $state(false);
  async function loadRootConfig() {
    rootLoading = true;
    rootError = "";
    try {
      rootConfig = await rootCommandsApi.get();
      rootRules = rootConfig.rules.map((rule) => ({
        command: rule.command.split("/").pop() ?? rule.command,
        argsText: rule.args.join("\n"),
        enabled: rule.enabled,
      }));
    } catch (error) {
      rootError =
        error instanceof Error
          ? error.message
          : "Gagal memuat konfigurasi root";
    } finally {
      rootLoading = false;
    }
  }
  async function saveRootConfig() {
    rootSaving = true;
    rootError = "";
    rootSaved = false;
    try {
      const rules = rootRules.map((rule) => {
        const args = rule.argsText
          .split(/\r?\n/)
          .filter((arg) => arg.length > 0);
        return {
          command: rule.command.trim().split("/").pop() ?? rule.command.trim(),
          args,
          enabled: rule.enabled,
        };
      });
      rootConfig = await rootCommandsApi.save({
        rules,
      });
      rootSaved = true;
    } catch (error) {
      rootError =
        error instanceof Error
          ? error.message
          : "Gagal menyimpan konfigurasi root";
    } finally {
      rootSaving = false;
    }
  }
  const selectedTool = $derived(
    tools.items.find((tool) => tool.name === selectedName) ?? null,
  );
  const filtered = $derived.by(() => {
    const query = search.trim().toLowerCase();
    return tools.items.filter(
      (tool) =>
        (risk === "all" || tool.risk === risk) &&
        (!query ||
          (
            tool.name +
            " " +
            tool.description +
            " " +
            tool.group +
            " " +
            tool.category
          )
            .toLowerCase()
            .includes(query)),
    );
  });
  // ---- Change a whole category at once -------------------------------
  type BulkChoice = "always_allow" | "require_approval" | "blocked" | "default" | "mixed";
  const bulkOptions: { value: BulkChoice; label: string; description: string }[] = [
    { value: "always_allow", label: "Semua diizinkan", description: "Semua tool di kategori ini jalan tanpa bertanya." },
    { value: "require_approval", label: "Semua perlu persetujuan", description: "Setiap pemanggilan menunggu persetujuanmu." },
    { value: "blocked", label: "Semua diblokir", description: "Tool di kategori ini tidak bisa dipakai." },
    { value: "default", label: "Ikuti bawaan", description: "Hapus pengaturan khusus; tiap tool kembali ke izin bawaannya." },
  ];
  const mixedOption = { value: "mixed" as BulkChoice, label: "Campuran", description: "Tool di kategori ini punya izin berbeda-beda." };
  const allInCategory = (category: string) =>
    category === otherToolCategory.id
      ? tools.items.filter((tool) => !knownCategoryIds.has(tool.category))
      : tools.items.filter((tool) => tool.category === category);
  function categoryChoice(items: Tool[]): BulkChoice {
    if (items.every((tool) => tool.permissionOverride === null)) return "default";
    const first = items[0]?.permissionOverride;
    return first && first !== "custom" && items.every((tool) => tool.permissionOverride === first) ? first : "mixed";
  }
  let bulkTarget = $state<{ label: string; names: string[]; choice: BulkChoice } | null>(null);
  const bulkLabel = (choice: BulkChoice) => bulkOptions.find((option) => option.value === choice)?.label.toLowerCase() ?? "";
  async function applyBulk() {
    const target = bulkTarget;
    bulkTarget = null;
    if (!target || target.choice === "mixed") return;
    await tools.setBulkPermission(target.names, target.choice === "default" ? null : target.choice);
  }

  const categoryTools = (category: string) =>
    category === otherToolCategory.id
      ? filtered.filter((tool) => !knownCategoryIds.has(tool.category))
      : filtered.filter((tool) => tool.category === category);
  function handleToolPermission(tool: Tool, permission: ToolPermission | null) {
    if (permission === "custom") {
      customRuleTarget = { kind: "tool", tool };
      return;
    }
    void tools.setPermission(tool, permission);
  }
  async function saveCustomRule(rule: ToolCustomRule): Promise<boolean> {
    const target = customRuleTarget;
    if (!target) return false;
    const saved =
      target.kind === "tool"
        ? await tools.setPermission(target.tool, "custom", rule)
        : await tools.setSectionPermission(target.section, "custom", rule);
    if (saved) {
      customRuleTarget = null;
    }
    return saved;
  }
  function getCustomRuleFields(): ToolInputField[] {
    const target = customRuleTarget;
    if (!target) return [];
    if (target.kind === "tool") return target.tool.inputFields ?? [];
    const sectionTools = tools.items.filter(
      (tool) => tool.section === target.section,
    );
    const first = sectionTools[0];
    if (!first) return [];
    return first.inputFields.filter((field) =>
      sectionTools.every((tool) =>
        tool.inputFields.some(
          (candidate) =>
            candidate.path === field.path && candidate.type === field.type,
        ),
      ),
    );
  }
  onMount(() => {
    void tools.load();
    void loadRootConfig();
    const onInstanceChange = () => {
      selectedName = null;
      customRuleTarget = null;
      rootConfig = null;
      rootRules = [];
      void tools.load();
      void loadRootConfig();
    };
    window.addEventListener("toolsmith-console:instance-change", onInstanceChange);
    return () =>
      window.removeEventListener(
        "toolsmith-console:instance-change",
        onInstanceChange,
      );
  });
</script>

<Panel
  title={t('Tool permissions')}
  description={t('Atur izin eksekusi dan exposure tool.')}
>
  {#if tools.loading}
    <ToolListSkeleton />
  {:else}
    <div
      class="flex flex-col gap-3 bg-surface-raised px-4 py-4 sm:flex-row sm:items-center"
    >
      <SearchInput
        class="flex-1"
        bind:value={search}
        placeholder={t('Cari nama atau deskripsi tool…')}
        label={t('Search tools')}
      /><OptionDropdown
        label={t('Filter risiko')}
        class="w-full rounded-lg border-line/70 bg-surface-raised sm:w-40"
        width="w-48"
        value={risk}
        options={riskOptions}
        onchange={(value) => (risk = value as RiskFilter)}
      />
    </div>
    {#if tools.error}<p
        class="border-b border-line px-4 py-2 text-sm text-danger"
        role="alert"
      >
        {tools.error}
      </p>{/if}
    {#if filtered.length}
      <div class="space-y-4 px-3 pb-3 sm:px-4 sm:pb-4">
        {#each categories as category (category.id)}
          {@const items = categoryTools(category.id)}
          {@const everyTool = allInCategory(category.id)}
          {@const choice = categoryChoice(everyTool)}
          {@const exposedCount = everyTool.filter((tool) => tool.exposed).length}
          {#if items.length}
            <section
              class="w-full overflow-hidden rounded-lg border border-line/70 bg-surface-raised transition-colors"
            >
              <div
                class="flex w-full items-center gap-3 bg-surface-hover/50 px-3 py-3 transition-colors sm:px-4"
              >
                <button
                  type="button"
                  class={[
                    "flex min-w-0 flex-1 items-center gap-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-link",
                    expandedCategories.includes(category.id)
                      ? "text-fg"
                      : "text-fg-subtle",
                  ]}
                  aria-expanded={expandedCategories.includes(category.id)}
                  aria-controls={"tools-category-" + category.id}
                  onclick={() =>
                    (expandedCategories = expandedCategories.includes(
                      category.id,
                    )
                      ? expandedCategories.filter(
                          (item) => item !== category.id,
                        )
                      : [...expandedCategories, category.id])}
                >
                  <span
                    class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-active/70 text-fg-subtle"
                    ><Folder size={16} strokeWidth={1.8} /></span
                  >
                  <span class="min-w-0 flex-1">
                    <span class="flex flex-wrap items-center gap-2">
                      <span class="text-sm font-medium text-fg"
                        >{t(category.label)}</span
                      >
                      <span
                        class="inline-flex min-w-6 items-center justify-center rounded-full bg-surface-active/70 px-2 py-0.5 text-xs tabular-nums text-fg-muted"
                        title={t("{v0} dari {v1} tool aktif", { v0: exposedCount, v1: everyTool.length })}
                        >{exposedCount === everyTool.length ? items.length : exposedCount + "/" + everyTool.length}</span
                      >
                    </span>
                    <span class="mt-0.5 block truncate text-xs text-fg-subtle"
                      >{t(category.description)}</span
                    >
                  </span>
                </button>
                <OptionDropdown
                  label={t("Izin semua tool ") + category.label}
                  class="h-7 shrink-0 rounded-md border-line/70 bg-surface-raised text-xs"
                  width="w-64"
                  placement="auto"
                  value={choice}
                  disabled={everyTool.some((tool) => tools.updating.has(tool.name))}
                  options={choice === "mixed" ? [mixedOption, ...bulkOptions] : bulkOptions}
                  onchange={(value) => {
                    if (value !== "mixed") bulkTarget = { label: category.label, names: everyTool.map((tool) => tool.name), choice: value };
                  }}
                />
                <!-- Same column as each tool's switch: all on, all off, or some (mixed). Mixed turns all on. -->
                <div class="flex w-9 shrink-0 justify-center">
                  <Switch
                    checked={exposedCount === everyTool.length}
                    mixed={exposedCount > 0 && exposedCount < everyTool.length}
                    disabled={everyTool.some((tool) => tools.updating.has(tool.name))}
                    label={exposedCount === everyTool.length ? t("Matikan semua tool ") + category.label : t("Aktifkan semua tool ") + category.label}
                    onchange={() => void tools.setBulkExposed(everyTool.map((tool) => tool.name), exposedCount < everyTool.length)}
                  />
                </div>
                <button
                  type="button"
                  class="rounded-md p-1 text-fg-faint transition-colors hover:bg-surface-hover hover:text-fg"
                  aria-label={(expandedCategories.includes(category.id)
                    ? t("Ciutkan ")
                    : t("Buka ")) + category.label}
                  aria-expanded={expandedCategories.includes(category.id)}
                  onclick={() =>
                    (expandedCategories = expandedCategories.includes(
                      category.id,
                    )
                      ? expandedCategories.filter(
                          (item) => item !== category.id,
                        )
                      : [...expandedCategories, category.id])}
                >
                  <ChevronDown
                    size={16}
                    strokeWidth={1.8}
                    class={[
                      "transition-transform duration-200",
                      expandedCategories.includes(category.id)
                        ? "rotate-180"
                        : "rotate-0",
                    ]}
                  />
                </button>
              </div>
              {#if expandedCategories.includes(category.id)}
                <div
                  id={"tools-category-" + category.id}
                  class="border-t border-line/50 bg-surface-raised pb-2"
                >
                  <div class="px-1 sm:px-2">
                    {#each items as tool (tool.name)}
                      <ToolRow
                        {tool}
                        updating={tools.updating.has(tool.name)}
                        ontoggle={(item: Tool) => tools.toggleExposure(item)}
                        onpermission={handleToolPermission}
                        ondetail={(item: Tool) => (selectedName = item.name)}
                      />
                    {/each}
                  </div>
                </div>
              {/if}
            </section>
          {/if}
        {/each}
      </div>
    {:else}
      <EmptyState
        icon={Wrench}
        title={t('Tidak ada tool yang cocok')}
        description={t('Coba kata kunci atau filter risiko yang berbeda.')}
      />
    {/if}
  {/if}
</Panel>
<Modal
  open={selectedTool !== null}
  title={selectedTool?.name ?? t("Detail tool")}
  description={t('Informasi tool dan parameter')}
  onclose={() => (selectedName = null)}
  width="max-w-3xl"
>
  {#if selectedTool}
    <div class="space-y-5 p-4 sm:p-5">
      <div class="flex flex-wrap items-center gap-2">
        <span
          class="rounded-md border border-line bg-surface-muted px-2 py-1 font-mono text-sm text-fg"
          >{selectedTool.name}</span
        ><RiskBadge risk={selectedTool.risk} /><span
          class="text-xs text-fg-subtle">{selectedTool.group}</span
        >
      </div>
      <MarkdownContent
        content={selectedTool.description ||
          "Tidak ada deskripsi untuk tool ini."}
        class="max-w-3xl text-sm leading-6 text-fg-subtle"
      />
      <section class="rounded-lg border border-line">
        <div class="border-b border-line px-4 py-3">
          <h3 class="text-sm font-medium text-fg">{t('Parameter yang tersedia')}</h3>
          <p class="mt-1 text-xs leading-5 text-fg-subtle">
            {t('Penjelasan parameter yang digunakan saat tool dijalankan.')}
          </p>
        </div>
        {#if selectedTool.inputFields?.length}
          <div class="divide-y divide-line">
            {#each selectedTool.inputFields as field (field.path)}
              <div
                class="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:gap-4"
              >
                <div class="min-w-0 sm:w-1/3">
                  <p class="text-sm font-medium text-fg">
                    {field.path
                      .split(".")
                      .map((part) =>
                        part
                          .replace(/[_-]+/g, " ")
                          .replace(/\b\w/g, (char) => char.toLocaleUpperCase()),
                      )
                      .join(" › ")}
                  </p>
                  <p class="mt-0.5 text-xs text-fg-faint">
                    {field.type === "boolean"
                      ? t("Ya atau tidak")
                      : field.type === "integer"
                        ? t("Bilangan bulat")
                        : field.type === "number"
                          ? t("Angka")
                          : field.type === "array"
                            ? t("Daftar nilai")
                            : field.type === "object"
                              ? t("Sekumpulan properti")
                              : field.type === "enum"
                                ? t("Pilihan yang tersedia")
                                : field.type === "string"
                                  ? t("Teks")
                                  : t("Nilai")}{field.required
                      ? t(" · Harus diisi")
                      : t(" · Opsional")}
                  </p>
                </div>
                <div class="min-w-0 flex-1">
                  <MarkdownContent
                    content={field.description ||
                      (field.path.split(".").at(-1) ?? field.path)
                        .replace(/[_-]+/g, " ")
                        .replace(/\b\w/g, (char) => char.toLocaleUpperCase()) +
                        " yang digunakan tool ini."}
                    class="text-sm leading-5 text-fg-subtle"
                  />{#if field.enum?.length}<p
                      class="mt-1 text-xs text-fg-faint"
                    >
                      {t('Pilihan: {v0}', { v0: field.enum.join(", ") })}
                    </p>{/if}
                </div>
              </div>
            {/each}
          </div>
        {:else}
          <p class="px-4 py-4 text-sm text-fg-subtle">
            {t('Tool ini tidak menyediakan metadata parameter.')}
          </p>
        {/if}
      </section>
      {#if selectedTool.name === "sudo_exec"}
        <section class="space-y-4 rounded-lg border border-line p-4">
          <div>
            <h3 class="text-sm font-medium text-fg">{t('Whitelist sudo')}</h3>
            <p class="mt-1 text-sm leading-5 text-fg-subtle">
              {t('Whitelist root berlaku hanya untuk instance Toolsmith yang sedang dipilih. Executable dan seluruh argumen harus cocok persis; shell, wildcard, dan command chaining ditolak. Whitelist ini tetap wajib dipenuhi meskipun permission tool diatur ke Selalu Izinkan.')}
            </p>
          </div>
          {#if rootLoading}<ListSkeleton
              class="rounded-lg border border-line"
              rows={2}
              leading={false}
              actions={1}
              label={t('Memuat konfigurasi instance')}
            />{/if}
          {#if rootConfig && !rootConfig.encryptionConfigured}<p
              class="text-sm text-warning"
              role="status"
            >
              {t('Atur')} <code>security.encryption_key</code> {t('di config instance Toolsmith (minimal 32 karakter), lalu restart instance agar password dapat disimpan terenkripsi.')}
            </p>{/if}
          {#if rootConfig?.passwordConfigured}<p class="text-sm text-fg-subtle">
              {t('Password sudo sudah tersimpan terenkripsi. Nilainya tidak ditampilkan kembali.')}
            </p>{:else}<p class="text-sm text-fg-subtle">
              {t('Password sudo belum dikonfigurasi.')}
            </p>{/if}
          <div class="space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 class="text-sm font-medium text-fg">
                  {t('Daftar perintah yang diizinkan')}
                </h4>
                <p class="mt-1 text-xs text-fg-subtle">
                  {t('Setiap entri membatasi satu perintah dengan argumen yang cocok persis.')}
                </p>
              </div>
              <button
                type="button"
                class="rounded-md border border-line px-3 py-2 text-sm text-fg hover:bg-surface-hover"
                onclick={() =>
                  (rootRules = [
                    ...rootRules,
                    { command: "", argsText: "", enabled: true },
                  ])}>{t('+ Tambah perintah')}</button
              >
            </div>
            {#each rootRules as rule, index (index)}
              <div
                class="space-y-4 rounded-xl border border-line/80 bg-surface-raised p-4"
              >
                <div class="flex flex-wrap items-center justify-between gap-3">
                  <div class="flex items-center gap-2">
                    <span
                      class="flex size-7 items-center justify-center rounded-md bg-surface-muted text-xs font-semibold text-fg-subtle"
                      >{index + 1}</span
                    ><span class="text-sm font-medium text-fg"
                      >{t('Perintah whitelist')}</span
                    ><span
                      class={`rounded-full px-2 py-0.5 text-xs ${rule.enabled ? "bg-success/10 text-success" : "bg-surface-muted text-fg-subtle"}`}
                      >{rule.enabled ? t("Diaktifkan") : t("Dinonaktifkan")}</span
                    >
                  </div>
                  <div class="flex items-center gap-3">
                    <label
                      class="inline-flex cursor-pointer items-center gap-2 text-sm text-fg"
                      ><span>{t('Aktif')}</span><input
                        type="checkbox"
                        bind:checked={rule.enabled}
                        class="peer sr-only"
                      /><span
                        aria-hidden="true"
                        class="relative h-5 w-9 shrink-0 rounded-full bg-surface-muted transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:bg-accent peer-checked:after:translate-x-4 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent"
                      ></span></label
                    ><button
                      type="button"
                      class="rounded-md border border-line px-2.5 py-1.5 text-sm text-fg-subtle hover:border-danger/40 hover:text-danger"
                      onclick={() =>
                        (rootRules = rootRules.filter((_, i) => i !== index))}
                      >{t('Hapus')}</button
                    >
                  </div>
                </div>
                <div class="grid gap-4 md:grid-cols-2">
                  <label class="block min-w-0 space-y-1.5 text-sm text-fg"
                    ><span class="font-medium">{t('Nama command')}</span><input
                      bind:value={rule.command}
                      placeholder={t('systemctl')}
                      spellcheck="false"
                      class="w-full rounded-lg border border-line-field bg-field px-3 py-2.5 font-mono text-sm text-fg outline-none focus:border-accent/60"
                    /><span class="block text-xs leading-5 text-fg-subtle"
                      >{t('Nama perintah sistem, tanpa path. Backend akan mencari executable di direktori sistem tepercaya.')}</span
                    ></label
                  >
                  <div class="min-w-0 space-y-1.5">
                    <label class="block space-y-1.5 text-sm text-fg"
                      ><span class="font-medium">{t('Argumen (satu per baris)')}</span
                      ><textarea
                        bind:value={rule.argsText}
                        rows="3"
                        placeholder={t("restart\nnginx")}
                        spellcheck="false"
                        class="w-full resize-y rounded-lg border border-line-field bg-field px-3 py-2.5 font-mono text-sm text-fg outline-none focus:border-accent/60"
                      ></textarea></label
                    >
                    <p class="text-xs leading-5 text-fg-subtle">
                      {t('Isi parameter setelah executable. Contoh di atas berarti')} <code
                        >systemctl restart nginx</code
                      >{t('. Kosongkan jika perintah tidak membutuhkan argumen.')}
                    </p>
                  </div>
                </div>
                <div
                  class="rounded-lg border border-line/70 bg-surface px-3 py-2.5"
                >
                  <p
                    class="mb-1 text-[11px] font-medium uppercase tracking-wide text-fg-subtle"
                  >
                    {t('Ringkasan perintah')}
                  </p>
                  <code class="break-all text-xs text-fg">{[
                    rule.command || "nama-command",
                    ...rule.argsText.split(/\r?\n/).filter((arg) => arg.length > 0),
                  ].join(" ")}</code>
                </div>
              </div>
            {/each}
            {#if !rootRules.length}<p
                class="rounded-lg border border-dashed border-line p-5 text-center text-sm text-fg-subtle"
              >
                {t('Whitelist masih kosong. Tambahkan perintah yang secara eksplisit diizinkan untuk dijalankan sebagai root.')}
              </p>{/if}
          </div>
          <p class="text-sm text-fg-subtle">{t('Password sudo dikelola melalui')} <strong>{t('Settings → Sudo')}</strong>{t('. Whitelist perintah root tetap diatur di sini.')}</p>
          {#if rootError}<p class="text-sm text-danger" role="alert">
              {t(rootError)}
            </p>{/if}
          {#if rootSaved}<p class="text-sm text-success" role="status">
              {t('Whitelist perintah root berhasil disimpan untuk instance ini.')}
            </p>{/if}
          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={rootSaving || rootLoading}
              class="rounded-md bg-accent px-3.5 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
              onclick={() => void saveRootConfig()}
              >{rootSaving ? t("Menyimpan…") : t("Simpan whitelist")}</button
            ><button
              type="button"
              disabled={rootLoading}
              class="rounded-md border border-line px-3.5 py-2 text-sm text-fg hover:bg-surface-hover disabled:opacity-50"
              onclick={() => void loadRootConfig()}
              >{rootLoading ? t("Memuat…") : t("Muat ulang")}</button
            >
          </div>
        </section>
      {/if}
    </div>
  {/if}
</Modal>
<CustomRuleBuilder
  open={customRuleTarget !== null}
  title={customRuleTitle}
  initialRule={customRuleInitial}
  fields={getCustomRuleFields()}
  oncancel={() => {
    customRuleTarget = null;
  }}
  onsave={saveCustomRule}
/>

<ConfirmDialog
  open={bulkTarget !== null}
  title={bulkTarget ? t("Ubah izin ") + bulkTarget.label + "?" : ""}
  description={bulkTarget
    ? bulkTarget.names.length + t(" tool di kategori ini akan ") + (bulkTarget.choice === "default" ? t("kembali ke izin bawaannya") : t("diubah menjadi ") + bulkLabel(bulkTarget.choice)) + t(". Pengaturan khusus tiap tool di kategori ini diganti.")
    : ""}
  confirmLabel={t('Ubah semua')}
  destructive={bulkTarget?.choice === "blocked"}
  onconfirm={() => void applyBulk()}
  oncancel={() => (bulkTarget = null)}
/>
