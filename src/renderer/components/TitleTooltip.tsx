import type { JSX } from "@solidjs/web";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-sdk/solid/tooltip";
import { type ComponentProps, omit } from "solid-js";

import { tooltipContent } from "./styles";

// Shows a title in full only when the ellipsis cut it off. Render the trigger's own element through `render`.
export function TitleTooltip(
  props: ComponentProps<typeof TooltipTrigger> & { title: string; icon?: JSX.Element },
) {
  let text: HTMLSpanElement | undefined;

  return (
    <Tooltip
      type="label"
      onOpenChange={(open, details) => {
        if (open && text!.scrollWidth <= text!.clientWidth) details.cancel();
      }}
    >
      <TooltipTrigger {...omit(props, "title", "icon")}>
        {props.icon}
        <span ref={(element) => (text = element)} class="truncate">
          {props.title}
        </span>
      </TooltipTrigger>
      <TooltipContent class={tooltipContent}>{props.title}</TooltipContent>
    </Tooltip>
  );
}
