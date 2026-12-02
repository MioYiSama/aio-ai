import type { JSX } from "@solidjs/web";
import { Button } from "@ui-sdk/solid/button";
import { Errored, Loading } from "solid-js";

import { m } from "../paraglide/messages.js";
import { pressable } from "./styles";

export function QueryBoundary(props: {
  children: JSX.Element;
  fallback?: JSX.Element;
  errorFallback?: (error: unknown, reset: () => void) => JSX.Element;
  inline?: boolean;
}) {
  return (
    <Errored
      fallback={(error, reset) =>
        props.errorFallback ? (
          props.errorFallback(error, reset)
        ) : props.inline ? (
          <div role="alert" class="text-danger flex items-center gap-2 text-xs">
            <span>{m.load_failed()}</span>
            <button type="button" class="underline" onClick={reset}>
              {m.retry()}
            </button>
          </div>
        ) : (
          <div role="alert" class="flex flex-col items-start gap-2 px-2 py-1.5 text-sm">
            <p class="text-danger">{m.load_failed()}</p>
            <Button type="button" class={pressable} onClick={reset}>
              {m.retry()}
            </Button>
          </div>
        )
      }
    >
      <Loading fallback={props.fallback}>{props.children}</Loading>
    </Errored>
  );
}
