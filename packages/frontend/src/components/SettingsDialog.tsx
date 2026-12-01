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

import { m } from "../paraglide/messages.js";
import { getLocale, isLocale, setLocale } from "../paraglide/runtime.js";
import { isTheme, setTheme, theme } from "../theme";
import { SettingsIcon } from "./icons";
import {
  dialogBackdrop,
  dialogContent,
  pressable,
  segmentedIndicator,
  sidebarButton,
} from "./styles";

export function SettingsDialog() {
  return (
    <Dialog>
      <DialogTrigger class={sidebarButton}>
        <SettingsIcon class="text-fg-muted size-4 shrink-0" />
        {m.settings()}
      </DialogTrigger>
      <DialogBackdrop class={dialogBackdrop} />
      <DialogContent class={dialogContent}>
        <DialogTitle class="text-base font-semibold">{m.settings()}</DialogTitle>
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
        <div class="flex justify-end">
          <DialogClose class={pressable}>{m.close()}</DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}
