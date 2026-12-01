declare module "*.svg?solid" {
  import type { ComponentProps } from "@solidjs/web";
  import type { Component } from "solid-js";

  const SvgComponent: Component<
    ComponentProps<"svg"> & {
      title?: string | null;
      titleId?: string;
      desc?: string | null;
      descId?: string;
    }
  >;
  export default SvgComponent;
}
