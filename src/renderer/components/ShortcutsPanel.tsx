import {
  createAppHotkeyList,
  createFormatForDisplay,
  createHotkeyRecorder,
  type RegisteredAppHotkeyListItem,
  useCustomHotkeys,
} from "@tanstack/solid-hotkeys";
import { Button } from "@ui-sdk/solid/button";
import { createSignal, For, Show } from "solid-js";

import { m } from "#renderer/paraglide/messages.js";

import { RotateCcwIcon } from "./icons";
import { iconButton, pressable } from "./styles";

export function ShortcutsPanel() {
  const list = createAppHotkeyList();
  const { resetCustomHotkeys } = useCustomHotkeys();

  return (
    <div class="flex flex-col gap-4">
      <ul class="divide-line divide-y">
        <For each={list()} keyed={(item) => item.appHotkey.id}>
          {(item) => <ShortcutRow item={item()} />}
        </For>
      </ul>
      <Button
        class={`${pressable} self-start`}
        disabled={!list().some((item) => item.isCustom)}
        onClick={resetCustomHotkeys}
      >
        {m.shortcuts_reset_all()}
      </Button>
    </div>
  );
}

function ShortcutRow(props: { item: RegisteredAppHotkeyListItem }) {
  const formatForDisplay = createFormatForDisplay();
  const { findConflicts, setCustomHotkey, resetCustomHotkey } = useCustomHotkeys();
  const [error, setError] = createSignal<string>();

  const id = props.item.appHotkey.id;
  const name = () => props.item.appHotkey.meta?.name ?? id;

  const recorder = createHotkeyRecorder({
    validate: (hotkey, context) => {
      const [conflict] = findConflicts(id, hotkey, context);
      return conflict ? m.shortcut_conflict({ name: conflict.meta?.name ?? conflict.id }) : true;
    },
    onReject: (rejection) => setError(rejection.message ?? m.shortcut_invalid()),
    onRecord: (hotkey, context) => {
      setError(undefined);
      setCustomHotkey(id, hotkey, context);
    },
    // Backspace or Delete with nothing recorded unbinds it.
    onClear: () => {
      setError(undefined);
      setCustomHotkey(id, null);
      recorder.stopRecording();
    },
    onCancel: () => setError(undefined),
  });

  const keys = () => {
    const hotkey = props.item.appHotkey.hotkey;
    if (!hotkey) return [];
    return typeof hotkey === "string"
      ? formatForDisplay(hotkey, { parts: true })
      : formatForDisplay(hotkey, { parts: true }).flat();
  };

  return (
    <li class="flex flex-col gap-1 py-2">
      <div class="flex min-h-9 items-center gap-3">
        <span class="min-w-0 flex-1 truncate">{name()}</span>
        <Button
          aria-label={m.shortcut_change({ name: name() })}
          data-recording={recorder.isRecording() || undefined}
          class={`${pressable} data-recording:ring-accent min-w-28 shrink-0 justify-center gap-1 px-2 font-normal data-recording:ring-2`}
          onClick={() =>
            recorder.isRecording() ? recorder.cancelRecording() : recorder.startRecording()
          }
        >
          <Show
            when={!recorder.isRecording()}
            fallback={<span class="text-fg-muted">{m.shortcut_recording()}</span>}
          >
            <Show
              when={keys().length > 0}
              fallback={<span class="text-fg-muted">{m.shortcut_none()}</span>}
            >
              <For each={keys()}>
                {(key) => (
                  <kbd class="border-line bg-canvas grid h-6 min-w-6 place-items-center rounded border px-1.5 font-sans text-xs">
                    {key}
                  </kbd>
                )}
              </For>
            </Show>
          </Show>
        </Button>
        <Button
          aria-label={m.shortcut_reset({ name: name() })}
          class={[iconButton, "shrink-0", !props.item.isCustom && "invisible"]}
          onClick={() => {
            setError(undefined);
            resetCustomHotkey(id);
          }}
        >
          <RotateCcwIcon class="size-4 shrink-0" />
        </Button>
      </div>
      <Show when={recorder.isRecording() || error()}>
        <p
          role={error() ? "alert" : undefined}
          class={["text-xs text-pretty", error() ? "text-danger" : "text-fg-muted"]}
        >
          {error() ?? m.shortcut_recording_hint()}
        </p>
      </Show>
    </li>
  );
}
