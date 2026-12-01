import { readFile } from "node:fs/promises";
import { basename } from "node:path";

import {
  optimize,
  type Config as SvgoConfig,
  type XastChild,
  type XastElement,
  type XastRoot,
} from "svgo";
import { createFilter, type FilterPattern, type Plugin } from "vite";

export interface Options {
  /**
   * Modules to load as Solid components, matched against resolved ids.
   * @default "**\/*.svg?solid"
   */
  include?: FilterPattern;
  exclude?: FilterPattern;
  /**
   * Optimize with SVGO before conversion. `true` runs `preset-default`; a config object runs
   * its own plugins (`preset-default` when it lists none).
   * @default false
   */
  svgo?: boolean | SvgoConfig;
  /**
   * Keep `width` and `height` on the root `<svg>`.
   * @default true
   */
  dimensions?: boolean;
  /** Size the root `<svg>` to the font: `true` sets `width` and `height` to `1em`, a string or number sets that value. */
  icon?: boolean | string | number;
  /**
   * Where component props spread onto the root `<svg>`: `"start"` lets the SVG's own attributes win,
   * `"end"` lets props win, `false` ignores props.
   * @default "end"
   */
  expandProps?: "start" | "end" | false;
  /** Attributes added to the root `<svg>`. A value in braces is a JS expression: `{ fill: "{props.color}" }`. */
  svgProps?: Record<string, string>;
  /** Attribute values replaced on every element, keyed by the original value. Values in braces are JS expressions. */
  replaceAttrValues?: Record<string, string>;
  /** Render the `<title>` from the `title` prop (`null` empties it), labelled by the `titleId` prop. */
  titleProp?: boolean;
  /** Render the `<desc>` from the `desc` prop (`null` empties it), referenced by the `descId` prop. */
  descProp?: boolean;
}

/**
 * Appended to the query of every SVG this plugin turns into a component, so `@solidjs/vite-plugin`
 * compiles the JSX the module loads as.
 */
const LANG = "lang.tsx";
const LANG_QUERY = /[?&]lang\.tsx$/;

export default function solidSvgr(options: Options = {}): Plugin {
  const filter = createFilter(options.include ?? "**/*.svg?solid", options.exclude);

  return {
    name: "@aio-ai/solid-svgr",
    // Ahead of Vite's asset plugin, which would load the SVG as a URL.
    enforce: "pre",
    resolveId: {
      filter: { id: /\.svg(?:\?|$)/ },
      async handler(source, importer, resolveOptions) {
        const resolved = await this.resolve(source, importer, {
          ...resolveOptions,
          skipSelf: true,
        });
        // Vite's dependency scanner reads `.tsx` ids from disk itself, so it gets the SVG as an asset.
        const scan = "scan" in resolveOptions && resolveOptions.scan;
        if (
          !resolved ||
          resolved.external ||
          scan ||
          LANG_QUERY.test(resolved.id) ||
          !filter(resolved.id)
        ) {
          return resolved;
        }
        return { ...resolved, id: `${resolved.id}${resolved.id.includes("?") ? "&" : "?"}${LANG}` };
      },
    },
    load: {
      filter: { id: /\.svg\?(?:[^?]*&)?lang\.tsx$/ },
      async handler(id) {
        if (!filter(id.slice(0, -LANG.length - 1))) return null;
        const file = id.slice(0, id.indexOf("?"));
        this.addWatchFile(file);
        return compile(await readFile(file, "utf8"), file, options);
      },
    },
  };
}

function compile(source: string, file: string, options: Options): string {
  const { expandProps = "end", titleProp = false, descProp = false } = options;
  const svg = parse(source, file, options.svgo);
  const replacements = new Map(Object.entries(options.replaceAttrValues ?? {}));

  if (options.dimensions === false) {
    delete svg.attributes.width;
    delete svg.attributes.height;
  }
  if (options.icon !== undefined && options.icon !== false) {
    const size = options.icon === true ? "1em" : String(options.icon);
    svg.attributes.width = size;
    svg.attributes.height = size;
  }

  const attributes = attributeValues(svg, replacements);
  for (const [name, value] of Object.entries(options.svgProps ?? {})) {
    attributes.set(name, expressionValue(value));
  }

  const omitted: string[] = [];
  let children = "";
  if (titleProp) {
    omitted.push("title", "titleId");
    attributes.set("aria-labelledby", "{props.titleId}");
    children += propElement(svg, "title");
  }
  if (descProp) {
    omitted.push("desc", "descId");
    attributes.set("aria-describedby", "{props.descId}");
    children += propElement(svg, "desc");
  }
  for (const child of svg.children) children += renderNode(child, replacements);

  const rest = omitted.length
    ? `{...omit(props, ${omitted.map((name) => JSON.stringify(name)).join(", ")})}`
    : "{...props}";
  let open = "<svg";
  if (expandProps === "start") open += ` ${rest}`;
  open += renderAttributes(attributes);
  if (expandProps === "end") open += ` ${rest}`;

  const name = `Svg${basename(file, ".svg")
    .split(/[^a-zA-Z0-9]+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join("")}`;
  const imports = omitted.length ? 'import { omit } from "solid-js";\n' : "";
  return `${imports}export default function ${name}(props) {\n  return ${open}>${children}</svg>;\n}\n`;
}

/** Parses (and optimizes, when configured) the SVG through SVGO and returns its root `<svg>` element. */
function parse(source: string, file: string, svgo: Options["svgo"]): XastElement {
  const config: SvgoConfig = svgo === true ? {} : svgo || { plugins: [] };
  const result: { root?: XastRoot } = {};
  optimize(source, {
    ...config,
    path: file,
    plugins: [
      ...(config.plugins ?? ["preset-default"]),
      {
        name: "solid-svgr:capture",
        fn: (root) => {
          result.root = root;
        },
      },
    ],
  });
  const svg = result.root?.children.find(
    (node): node is XastElement => node.type === "element" && node.name === "svg",
  );
  if (!svg) throw new Error(`${file} has no root <svg> element.`);
  return svg;
}

/**
 * Takes the first `<title>` or `<desc>` child out of `svg` and renders it with its text and id
 * coming from props; the original text stays the fallback while the prop is `undefined`.
 */
function propElement(svg: XastElement, name: "title" | "desc"): string {
  const index = svg.children.findIndex((node) => node.type === "element" && node.name === name);
  const [original] = index === -1 ? [] : svg.children.splice(index, 1);
  const text =
    original?.type === "element"
      ? original.children
          .map((node) => (node.type === "text" || node.type === "cdata" ? node.value : ""))
          .join("")
      : "";
  const content = text
    ? `props.${name} === undefined ? ${JSON.stringify(text)} : props.${name}`
    : `props.${name}`;
  return `<${name} id={props.${name}Id}>{${content}}</${name}>`;
}

function renderNode(node: XastChild, replacements: Map<string, string>): string {
  switch (node.type) {
    case "element": {
      const attributes = renderAttributes(attributeValues(node, replacements));
      if (!node.children.length) return `<${node.name}${attributes} />`;
      let children = "";
      for (const child of node.children) children += renderNode(child, replacements);
      return `<${node.name}${attributes}>${children}</${node.name}>`;
    }
    case "text":
    case "cdata":
      return `{${JSON.stringify(node.value)}}`;
    default:
      return "";
  }
}

/** JSX attribute values of `element`, by attribute name, with `replaceAttrValues` applied. */
function attributeValues(
  element: XastElement,
  replacements: Map<string, string>,
): Map<string, string> {
  const values = new Map<string, string>();
  for (const [name, value] of Object.entries(element.attributes)) {
    const replacement = replacements.get(value);
    values.set(name, replacement === undefined ? stringValue(value) : expressionValue(replacement));
  }
  return values;
}

function renderAttributes(values: Map<string, string>): string {
  let attributes = "";
  for (const [name, value] of values) attributes += ` ${name}=${value}`;
  return attributes;
}

/** A user-supplied value: a JS expression when wrapped in braces, a string otherwise. */
function expressionValue(value: string): string {
  return /^\{[\s\S]*\}$/.test(value) ? value : stringValue(value);
}

function stringValue(value: string): string {
  return `"${value.replaceAll("&", "&amp;").replaceAll('"', "&quot;")}"`;
}
