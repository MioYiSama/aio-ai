import { createFileRoute } from "@tanstack/solid-router";
import { Field, FieldLabel } from "@ui-sdk/solid/field";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/solid/segmented-control";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/solid/tabs";

import { ModelSelect } from "#renderer/components/ModelSelect.tsx";
import { ProvidersPanel } from "#renderer/components/ProvidersPanel.tsx";
import { QueryBoundary } from "#renderer/components/QueryBoundary.tsx";
import { ShortcutsPanel } from "#renderer/components/ShortcutsPanel.tsx";
import { segmentedIndicator } from "#renderer/components/styles.ts";
import { WebServicePanel } from "#renderer/components/WebServicePanel.tsx";
import { isTheme, setTheme, theme } from "#renderer/lib/prefs/theme.ts";
import { useSettings, useUpdateSettings } from "#renderer/lib/rpc/queries.ts";
import { m } from "#renderer/paraglide/messages.js";
import { getLocale, isLocale, setLocale } from "#renderer/paraglide/runtime.js";

export const Route = createFileRoute("/settings")({
  component: RouteComponent,
});

const sectionTab =
  "text-fg-muted hover:bg-muted hover:text-fg data-selected:bg-muted data-selected:text-fg h-8 justify-start rounded-md border-0 px-3 font-normal transition-colors data-selected:font-medium";

// Switching to another tab unmounts the page; coming back opens the section left open.
let lastSection = "general";

function RouteComponent() {
  return (
    <Tabs
      defaultValue={lastSection}
      onValueChange={(section) => {
        if (section) lastSection = section;
      }}
      orientation="vertical"
      class="animate-in fade-in-0 mx-auto h-full min-h-0 w-full max-w-3xl px-6 pt-6 duration-300 ease-out"
    >
      <TabsList aria-label={m.settings()} class="w-36 shrink-0 gap-1 border-0 pe-3">
        <TabsTab value="general" class={sectionTab}>
          {m.settings_general()}
        </TabsTab>
        <TabsTab value="providers" class={sectionTab}>
          {m.settings_providers()}
        </TabsTab>
        <TabsTab value="web-service" class={sectionTab}>
          {m.settings_web_service()}
        </TabsTab>
        <TabsTab value="shortcuts" class={sectionTab}>
          {m.settings_shortcuts()}
        </TabsTab>
      </TabsList>
      <TabsPanel
        value="general"
        keepMounted
        class="scroll-fade-y flex min-w-0 flex-1 scrollbar-gutter-stable flex-col gap-6 overflow-y-auto ps-4 pe-2 pb-6"
      >
        <GeneralSettings />
      </TabsPanel>
      <TabsPanel value="providers" keepMounted class="min-h-0 min-w-0 flex-1 ps-4 pb-6">
        <ProvidersPanel />
      </TabsPanel>
      <TabsPanel
        value="web-service"
        keepMounted
        class="scroll-fade-y min-w-0 flex-1 overflow-y-auto ps-4 pe-2 pb-6"
      >
        <WebServicePanel />
      </TabsPanel>
      <TabsPanel
        value="shortcuts"
        keepMounted
        class="scroll-fade-y min-w-0 flex-1 overflow-y-auto ps-4 pe-2 pb-6"
      >
        <ShortcutsPanel />
      </TabsPanel>
    </Tabs>
  );
}

function GeneralSettings() {
  const settings = useSettings();
  const updateSettings = useUpdateSettings();

  return (
    <>
      <Field>
        <FieldLabel>{m.theme()}</FieldLabel>
        <SegmentedControl
          value={theme()}
          onValueChange={(next) => {
            if (isTheme(next)) setTheme(next);
          }}
        >
          <SegmentedControlIndicator class={segmentedIndicator} />
          <SegmentedControlItem value="system">{m.theme_system()}</SegmentedControlItem>
          <SegmentedControlItem value="light">{m.theme_light()}</SegmentedControlItem>
          <SegmentedControlItem value="dark">{m.theme_dark()}</SegmentedControlItem>
        </SegmentedControl>
      </Field>
      <Field>
        <FieldLabel>{m.language()}</FieldLabel>
        <SegmentedControl
          value={getLocale()}
          onValueChange={(locale) => {
            if (isLocale(locale)) void setLocale(locale);
          }}
        >
          <SegmentedControlIndicator class={segmentedIndicator} />
          <SegmentedControlItem value="zh">中文</SegmentedControlItem>
          <SegmentedControlItem value="en">English</SegmentedControlItem>
        </SegmentedControl>
      </Field>
      <Field>
        <FieldLabel>{m.small_model()}</FieldLabel>
        <QueryBoundary inline>
          <ModelSelect
            value={settings.data.smallModelId}
            placeholder={m.small_model_none()}
            noneLabel={m.small_model_none()}
            class="max-w-72"
            onValueChange={(smallModelId) =>
              void updateSettings.mutate({ smallModelId }).catch(console.error)
            }
          />
        </QueryBoundary>
      </Field>
    </>
  );
}
