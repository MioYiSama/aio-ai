import { Button } from "@ui-sdk/solid/button";
import { Field, FieldError, FieldLabel } from "@ui-sdk/solid/field";
import {
  PasswordInput,
  PasswordInputControl,
  PasswordInputToggle,
} from "@ui-sdk/solid/password-input";
import { createSignal, Errored, Loading, onCleanup, Show } from "solid-js";

import { useUpdateWebService, useWebService } from "#renderer/lib/rpc/queries.ts";
import { m } from "#renderer/paraglide/messages.js";

import { DeepSeekIcon } from "./icons";
import { pressable } from "./styles";

export function WebServicePanel() {
  const service = useWebService();
  const update = useUpdateWebService();
  const [apiKey, setApiKey] = createSignal("");

  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });

  async function save(key: string | null) {
    if (update.isPending) return;
    const result = await update.mutate({ apiKey: key }).catch(() => null);
    if (!disposed && result) setApiKey("");
  }

  return (
    <Errored fallback={() => <p class="text-danger">{m.web_service_load_failed()}</p>}>
      <Loading>
        <div class="flex max-w-lg flex-col gap-5">
          <div class="flex items-center gap-3">
            <DeepSeekIcon class="size-8 shrink-0" />
            <div class="min-w-0">
              <h3 class="font-medium">DeepSeek</h3>
              <p class="text-fg-muted text-sm">
                {service.data.hasApiKey ? m.web_service_connected() : m.web_service_disconnected()}
              </p>
            </div>
          </div>
          <p class="text-fg-muted text-sm">{m.web_service_disclosure()}</p>
          <form
            class="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (update.isPending) return;
              if (apiKey().trim()) void save(apiKey().trim());
            }}
          >
            <Field invalid={update.isError ? true : undefined}>
              <FieldLabel>{m.api_key()}</FieldLabel>
              <PasswordInput
                autoComplete="off"
                disabled={update.isPending}
                value={apiKey()}
                onValueChange={(value) => {
                  setApiKey(value);
                  update.reset();
                }}
              >
                <PasswordInputControl placeholder={m.web_service_key_placeholder()} />
                <PasswordInputToggle aria-label={m.show_api_key()} />
              </PasswordInput>
              <Show when={update.isError}>
                <FieldError match>{m.web_service_failed()}</FieldError>
              </Show>
            </Field>
            <Show when={update.isSuccess}>
              <p role="status" class="text-fg-muted text-sm">
                {m.web_service_saved()}
              </p>
            </Show>
            <div class="flex flex-wrap justify-end gap-2">
              <Show when={service.data.hasApiKey}>
                <Button
                  type="button"
                  class={`${pressable} me-auto`}
                  disabled={update.isPending}
                  onClick={() => void save(null)}
                >
                  {m.web_service_disconnect()}
                </Button>
              </Show>
              <Button
                type="submit"
                data-variant="solid"
                class={pressable}
                disabled={update.isPending || !apiKey().trim()}
              >
                {update.isPending ? m.web_service_saving() : m.save()}
              </Button>
            </div>
          </form>
        </div>
      </Loading>
    </Errored>
  );
}
