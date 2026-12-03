import type { JSX } from "@solidjs/web";
import { useQueryClient } from "@tanstack/solid-query";
import { Button } from "@ui-sdk/solid/button";
import { Errored, Loading } from "solid-js";

import { m } from "#renderer/paraglide/messages.js";

import { pressable } from "./styles";

export function QueryBoundary(props: {
  children: JSX.Element;
  fallback?: JSX.Element;
  errorFallback?: (error: unknown, retry: () => void) => JSX.Element;
  inline?: boolean;
}) {
  const queryClient = useQueryClient();

  return (
    <Errored
      fallback={(error, reset) => {
        // A failed query keeps its error, so re-reading it would only throw again.
        // Resetting it lets the next read fetch afresh.
        const retry = () => {
          void queryClient.resetQueries({ predicate: (query) => query.state.status === "error" });
          reset();
        };
        return props.errorFallback ? (
          props.errorFallback(error, retry)
        ) : props.inline ? (
          <div role="alert" class="text-danger flex items-center gap-2 text-xs">
            <span>{m.load_failed()}</span>
            <button type="button" class="underline" onClick={retry}>
              {m.retry()}
            </button>
          </div>
        ) : (
          <div role="alert" class="flex flex-col items-start gap-2 px-2 py-1.5 text-sm">
            <p class="text-danger">{m.load_failed()}</p>
            <Button type="button" class={pressable} onClick={retry}>
              {m.retry()}
            </Button>
          </div>
        );
      }}
    >
      <Loading fallback={props.fallback}>{props.children}</Loading>
    </Errored>
  );
}
