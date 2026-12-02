import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@ui-sdk/solid/dialog";
import { Field, FieldLabel } from "@ui-sdk/solid/field";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/solid/segmented-control";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/solid/tabs";

import { useSettings, useUpdateSettings } from "../lib/queries";
import { isTheme, setTheme, theme } from "../lib/theme";
import { m } from "../paraglide/messages.js";
import { getLocale, isLocale, setLocale } from "../paraglide/runtime.js";
import { SettingsIcon } from "./icons";
import { ModelSelect } from "./ModelSelect";
import { ProvidersPanel } from "./ProvidersPanel";
import { QueryBoundary } from "./QueryBoundary";
import { dialogBackdrop, dialogContent, iconButton, pressable, segmentedIndicator } from "./styles";
import { WebServicePanel } from "./WebServicePanel";

const settingsTab =
  "text-fg-muted hover:bg-muted hover:text-fg data-selected:bg-muted data-selected:text-fg h-8 justify-start rounded-md border-0 px-3 font-normal transition-colors data-selected:font-medium";

export function SettingsDialog() {
  return (
    <Dialog>
      <DialogTrigger
        aria-label={m.settings()}
        class={`${iconButton} hover:bg-muted fixed inset-s-(--titlebar-controls-start) top-2 z-10 [app-region:no-drag]`}
      >
        <SettingsIcon class="size-4 shrink-0" />
      </DialogTrigger>
      <DialogBackdrop class={dialogBackdrop} />
      <DialogContent
        class={`${dialogContent} h-[min(36rem,calc(100dvh-2rem))] w-[min(48rem,calc(100%-2rem))] overflow-hidden`}
      >
        <DialogTitle class="text-base font-semibold">{m.settings()}</DialogTitle>
        <Tabs defaultValue="general" orientation="vertical" class="min-h-0 flex-1">
          <TabsList aria-label={m.settings()} class="w-32 shrink-0 gap-1 border-0 pe-3">
            <TabsTab value="general" class={settingsTab}>
              {m.settings_general()}
            </TabsTab>
            <TabsTab value="providers" class={settingsTab}>
              {m.settings_providers()}
            </TabsTab>
            <TabsTab value="web-service" class={settingsTab}>
              {m.settings_web_service()}
            </TabsTab>
          </TabsList>
          <TabsPanel
            value="general"
            keepMounted
            class="scroll-fade-y flex min-w-0 flex-1 scrollbar-gutter-stable flex-col gap-6 overflow-y-auto ps-4 pe-2 pb-4"
          >
            <GeneralSettings />
          </TabsPanel>
          <TabsPanel value="providers" keepMounted class="min-h-0 min-w-0 flex-1 ps-4">
            <ProvidersPanel />
          </TabsPanel>
          <TabsPanel
            value="web-service"
            keepMounted
            class="scroll-fade-y min-w-0 flex-1 overflow-y-auto ps-4 pe-2 pb-4"
          >
            <WebServicePanel />
          </TabsPanel>
        </Tabs>
        <div class="flex justify-end">
          <DialogClose class={pressable}>{m.close()}</DialogClose>
        </div>
      </DialogContent>
    </Dialog>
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
