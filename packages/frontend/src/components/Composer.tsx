import type { Conversation } from "@aio-ai/backend/types";
import { createFormatForAria, createHotkey } from "@tanstack/solid-hotkeys";
import { Button } from "@ui-sdk/solid/button";
import { Textarea } from "@ui-sdk/solid/textarea";
import { createSignal, Show } from "solid-js";

import { m } from "../paraglide/messages.js";
import { useUpdateConversation } from "../queries";
import { EffortSlider } from "./EffortSlider";
import { ArrowUpIcon, SquareIcon } from "./icons";
import { ModelSelect } from "./ModelSelect";

const sendHotkey = "Mod+Enter";

const toolbarButton =
  "text-fg-muted hover:bg-muted hover:text-fg data-open:bg-muted data-open:text-fg h-8 min-w-0 gap-1.5 rounded-lg border-0 bg-transparent px-2.5 font-normal shadow-none transition-colors";

export function Composer(props: {
  conversation: Conversation;
  isLoading: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
}) {
  const updateConversation = useUpdateConversation();
  const [draft, setDraft] = createSignal("");
  const canSend = () => draft().trim() !== "" && props.conversation.modelId !== null;

  // Enter adds a line; the hotkey skips keys an input method is still composing.
  const [textarea, setTextarea] = createSignal<HTMLTextAreaElement>();
  const formatForAria = createFormatForAria();
  createHotkey(
    sendHotkey,
    () => send(),
    () => ({ target: textarea() }),
  );

  function send() {
    if (props.isLoading || !canSend()) return;
    props.onSend(draft().trim());
    setDraft("");
  }

  return (
    <form
      class="bg-surface border-line focus-within:border-line-strong rounded-2xl border shadow-xs transition-colors"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <Textarea
        autoResize
        aria-label={m.message_placeholder()}
        placeholder={m.message_placeholder()}
        value={draft()}
        onValueChange={setDraft}
        ref={setTextarea}
        aria-keyshortcuts={formatForAria(sendHotkey)}
        class="block max-h-[40vh] min-h-11 w-full resize-none border-0 bg-transparent px-4 pt-3 pb-1 shadow-none"
      />
      <div class="flex items-center gap-1 px-2 pb-2">
        <ModelSelect
          value={props.conversation.modelId}
          placeholder={m.select_model()}
          label={m.select_model()}
          side="top"
          class={`${toolbarButton} h-8 max-w-56`}
          onValueChange={(modelId) =>
            void updateConversation
              .mutate({ id: props.conversation.id, modelId })
              .catch(console.error)
          }
        />
        <EffortSlider
          value={props.conversation.reasoningEffort}
          class={toolbarButton}
          onCommit={(reasoningEffort) =>
            void updateConversation
              .mutate({ id: props.conversation.id, reasoningEffort })
              .catch(console.error)
          }
        />
        <div class="flex-1" />
        <Show
          when={props.isLoading}
          fallback={
            <Button
              type="submit"
              data-variant="solid"
              aria-label={m.send()}
              aria-keyshortcuts={formatForAria(sendHotkey)}
              disabled={!canSend()}
              class="size-8 rounded-full transition active:scale-90 disabled:opacity-40"
            >
              <ArrowUpIcon class="size-4 shrink-0" />
            </Button>
          }
        >
          <Button
            aria-label={m.stop()}
            class="size-8 rounded-full transition active:scale-90"
            onClick={() => props.onStop()}
          >
            <SquareIcon class="size-3.5 shrink-0 fill-current" />
          </Button>
        </Show>
      </div>
    </form>
  );
}
