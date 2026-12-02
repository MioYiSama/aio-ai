import textIcon from "@iconify-icons/vscode-icons/file-type-text";
import {
  createHighlighter,
  type Highlighter,
  type LanguageDefinition,
} from "@tanstack/highlight/core";
import { createSignal } from "solid-js";

type IconData = typeof textIcon;

interface LanguageEntry {
  label: string;
  grammar?: () => Promise<LanguageDefinition>;
  icon?: () => Promise<IconData>;
  deps?: readonly string[];
}

const lang = <K extends string>(
  loader: () => Promise<Record<string, unknown>>,
  key: K,
): (() => Promise<LanguageDefinition>) => {
  return async () => (await loader())[key] as LanguageDefinition;
};

const icon = (loader: () => Promise<{ default: IconData }>): (() => Promise<IconData>) => {
  return async () => (await loader()).default;
};

const registry: Record<string, LanguageEntry> = {
  bash: {
    label: "Bash",
    grammar: lang(() => import("@tanstack/highlight/languages/shell"), "shell"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-shell")),
  },
  batch: {
    label: "Batch",
    grammar: lang(() => import("@tanstack/highlight/languages/batch"), "batch"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-bat")),
  },
  c: {
    label: "C",
    grammar: lang(() => import("@tanstack/highlight/languages/c"), "c"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-c")),
  },
  clojure: {
    label: "Clojure",
    grammar: lang(() => import("@tanstack/highlight/languages/clojure"), "clojure"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-clojure")),
  },
  cmake: {
    label: "CMake",
    grammar: lang(() => import("@tanstack/highlight/languages/cmake"), "cmake"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-cmake")),
  },
  cpp: {
    label: "C++",
    grammar: lang(() => import("@tanstack/highlight/languages/cpp"), "cpp"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-cpp")),
  },
  csharp: {
    label: "C#",
    grammar: lang(() => import("@tanstack/highlight/languages/csharp"), "csharp"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-csharp")),
  },
  css: {
    label: "CSS",
    grammar: lang(() => import("@tanstack/highlight/languages/css"), "css"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-css")),
  },
  dart: {
    label: "Dart",
    grammar: lang(() => import("@tanstack/highlight/languages/dart"), "dart"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-dartlang")),
  },
  diff: {
    label: "Diff",
    grammar: lang(() => import("@tanstack/highlight/languages/diff"), "diff"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-diff")),
  },
  dockerfile: {
    label: "Dockerfile",
    grammar: lang(() => import("@tanstack/highlight/languages/dockerfile"), "dockerfile"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-docker")),
  },
  elixir: {
    label: "Elixir",
    grammar: lang(() => import("@tanstack/highlight/languages/elixir"), "elixir"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-elixir")),
  },
  fsharp: {
    label: "F#",
    grammar: lang(() => import("@tanstack/highlight/languages/fsharp"), "fsharp"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-fsharp")),
  },
  go: {
    label: "Go",
    grammar: lang(() => import("@tanstack/highlight/languages/go"), "go"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-go")),
  },
  graphql: {
    label: "GraphQL",
    grammar: lang(() => import("@tanstack/highlight/languages/graphql"), "graphql"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-graphql")),
  },
  haskell: {
    label: "Haskell",
    grammar: lang(() => import("@tanstack/highlight/languages/haskell"), "haskell"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-haskell")),
  },
  html: {
    label: "HTML",
    grammar: lang(() => import("@tanstack/highlight/languages/html"), "html"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-html")),
    deps: ["css", "js"],
  },
  ini: {
    label: "INI",
    grammar: lang(() => import("@tanstack/highlight/languages/ini"), "ini"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-ini")),
  },
  java: {
    label: "Java",
    grammar: lang(() => import("@tanstack/highlight/languages/java"), "java"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-java")),
  },
  js: {
    label: "JavaScript",
    grammar: lang(() => import("@tanstack/highlight/languages/js"), "js"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-js")),
  },
  json: {
    label: "JSON",
    grammar: lang(() => import("@tanstack/highlight/languages/json"), "json"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-json")),
  },
  jsx: {
    label: "JSX",
    grammar: lang(() => import("@tanstack/highlight/languages/jsx"), "jsx"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-reactjs")),
    deps: ["js"],
  },
  julia: {
    label: "Julia",
    grammar: lang(() => import("@tanstack/highlight/languages/julia"), "julia"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-julia")),
  },
  kotlin: {
    label: "Kotlin",
    grammar: lang(() => import("@tanstack/highlight/languages/kotlin"), "kotlin"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-kotlin")),
  },
  latex: {
    label: "LaTeX",
    grammar: lang(() => import("@tanstack/highlight/languages/latex"), "latex"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-tex")),
  },
  less: {
    label: "Less",
    grammar: lang(() => import("@tanstack/highlight/languages/less"), "less"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-less")),
  },
  lua: {
    label: "Lua",
    grammar: lang(() => import("@tanstack/highlight/languages/lua"), "lua"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-lua")),
  },
  makefile: {
    label: "Makefile",
    grammar: lang(() => import("@tanstack/highlight/languages/makefile"), "makefile"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-makefile")),
  },
  markdown: {
    label: "Markdown",
    grammar: lang(() => import("@tanstack/highlight/languages/markdown"), "markdown"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-markdown")),
  },
  mermaid: {
    label: "Mermaid",
    grammar: lang(() => import("@tanstack/highlight/languages/mermaid"), "mermaid"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-mermaid")),
  },
  objectivec: {
    label: "Objective-C",
    grammar: lang(() => import("@tanstack/highlight/languages/objectivec"), "objectivec"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-objectivec")),
  },
  php: {
    label: "PHP",
    grammar: lang(() => import("@tanstack/highlight/languages/php"), "php"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-php")),
    deps: ["html"],
  },
  powershell: {
    label: "PowerShell",
    grammar: lang(() => import("@tanstack/highlight/languages/powershell"), "powershell"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-powershell")),
  },
  protobuf: {
    label: "Protocol Buffers",
    grammar: lang(() => import("@tanstack/highlight/languages/protobuf"), "protobuf"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-protobuf")),
  },
  python: {
    label: "Python",
    grammar: lang(() => import("@tanstack/highlight/languages/python"), "python"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-python")),
  },
  r: {
    label: "R",
    grammar: lang(() => import("@tanstack/highlight/languages/r"), "r"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-r")),
  },
  ruby: {
    label: "Ruby",
    grammar: lang(() => import("@tanstack/highlight/languages/ruby"), "ruby"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-ruby")),
  },
  rust: {
    label: "Rust",
    grammar: lang(() => import("@tanstack/highlight/languages/rust"), "rust"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-rust")),
  },
  scala: {
    label: "Scala",
    grammar: lang(() => import("@tanstack/highlight/languages/scala"), "scala"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-scala")),
  },
  scss: {
    label: "SCSS",
    grammar: lang(() => import("@tanstack/highlight/languages/scss"), "scss"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-scss")),
  },
  shell: {
    label: "Shell",
    grammar: lang(() => import("@tanstack/highlight/languages/shell"), "shell"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-shell")),
  },
  sql: {
    label: "SQL",
    grammar: lang(() => import("@tanstack/highlight/languages/sql"), "sql"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-sql")),
  },
  svelte: {
    label: "Svelte",
    grammar: lang(() => import("@tanstack/highlight/languages/svelte"), "svelte"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-svelte")),
    deps: ["html", "css", "js", "ts"],
  },
  swift: {
    label: "Swift",
    grammar: lang(() => import("@tanstack/highlight/languages/swift"), "swift"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-swift")),
  },
  toml: {
    label: "TOML",
    grammar: lang(() => import("@tanstack/highlight/languages/toml"), "toml"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-toml")),
  },
  ts: {
    label: "TypeScript",
    grammar: lang(() => import("@tanstack/highlight/languages/ts"), "ts"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-typescript")),
  },
  tsx: {
    label: "TSX",
    grammar: lang(() => import("@tanstack/highlight/languages/tsx"), "tsx"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-reactts")),
    deps: ["ts"],
  },
  vue: {
    label: "Vue",
    grammar: lang(() => import("@tanstack/highlight/languages/vue"), "vue"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-vue")),
    deps: ["html", "css", "js", "ts"],
  },
  wat: {
    label: "WebAssembly",
    grammar: lang(() => import("@tanstack/highlight/languages/wat"), "wat"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-wasm")),
  },
  xml: {
    label: "XML",
    grammar: lang(() => import("@tanstack/highlight/languages/html"), "html"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-xml")),
  },
  yaml: {
    label: "YAML",
    grammar: lang(() => import("@tanstack/highlight/languages/yaml"), "yaml"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-yaml")),
  },
  zsh: {
    label: "Zsh",
    grammar: lang(() => import("@tanstack/highlight/languages/shell"), "shell"),
    icon: icon(() => import("@iconify-icons/vscode-icons/file-type-zsh")),
  },
};

const aliases: Record<string, string> = {
  bat: "batch",
  cmd: "batch",
  "c++": "cpp",
  cc: "cpp",
  cxx: "cpp",
  hpp: "cpp",
  h: "c",
  cs: "csharp",
  "c#": "csharp",
  docker: "dockerfile",
  ex: "elixir",
  exs: "elixir",
  fs: "fsharp",
  "f#": "fsharp",
  golang: "go",
  gql: "graphql",
  hs: "haskell",
  htm: "html",
  javascript: "js",
  mjs: "js",
  cjs: "js",
  jsonc: "json",
  kt: "kotlin",
  kts: "kotlin",
  tex: "latex",
  make: "makefile",
  md: "markdown",
  objc: "objectivec",
  "obj-c": "objectivec",
  ps1: "powershell",
  pwsh: "powershell",
  proto: "protobuf",
  py: "python",
  rb: "ruby",
  rs: "rust",
  sh: "shell",
  typescript: "ts",
  mts: "ts",
  cts: "ts",
  wasm: "wat",
  svg: "xml",
  yml: "yaml",
};

const iconUrlCache = new Map<string, string>();
const iconPromises = new Map<string, Promise<void>>();
const loadedGrammars = new Map<string, LanguageDefinition>();
const grammarPromises = new Map<string, Promise<void>>();

const [highlighter, setHighlighter] = createSignal<Highlighter>(
  createHighlighter({ languages: [] }),
);
const [iconRevision, setIconRevision] = createSignal(0);

export { highlighter };

function toDataUrl(data: IconData): string {
  // An image keeps SVG gradient and mask IDs local to each icon.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${data.width ?? 16} ${data.height ?? 16}">${data.body}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const fallbackIconUrl = toDataUrl(textIcon);

export function resolveLanguageKey(language: string | undefined): string {
  const written = language?.trim().toLowerCase() ?? "";
  if (!written) return "";
  if (Object.hasOwn(registry, written)) return written;
  if (Object.hasOwn(aliases, written)) return aliases[written]!;
  return written;
}

function loadGrammarRecursive(key: string): Promise<void> {
  if (!Object.hasOwn(registry, key)) return Promise.resolve();
  const existing = grammarPromises.get(key);
  if (existing) return existing;
  const entry = registry[key]!;
  if (!entry.grammar) return Promise.resolve();

  const promise = (async () => {
    if (entry.deps?.length) {
      await Promise.all(entry.deps.map((dep) => loadGrammarRecursive(dep)));
    }
    const def = await entry.grammar!();
    if (!loadedGrammars.has(def.name)) {
      loadedGrammars.set(def.name, def);
      setHighlighter(createHighlighter({ languages: [...loadedGrammars.values()] }));
    }
  })().catch((error) => {
    grammarPromises.delete(key);
    console.warn(`[highlight] Failed to load grammar for ${key}:`, error);
  });
  grammarPromises.set(key, promise);
  return promise;
}

export function ensureCodeLanguageAssets(language: string | undefined): void {
  const key = resolveLanguageKey(language);
  if (!Object.hasOwn(registry, key)) return;
  void loadGrammarRecursive(key);
  const entry = registry[key]!;
  if (entry.icon && !iconUrlCache.has(key) && !iconPromises.has(key)) {
    const promise = entry
      .icon()
      .then((data) => {
        iconUrlCache.set(key, toDataUrl(data));
        setIconRevision((v) => v + 1);
      })
      .catch((error) => {
        iconPromises.delete(key);
        console.warn(`[highlight] Failed to load icon for ${key}:`, error);
      });
    iconPromises.set(key, promise);
  }
}

export function describeCodeLanguage(language: string | undefined) {
  iconRevision();
  const written = language?.trim();
  const key = resolveLanguageKey(written);
  const entry = Object.hasOwn(registry, key) ? registry[key] : undefined;
  return {
    key,
    label: entry?.label ?? (written || undefined),
    icon: iconUrlCache.get(key) ?? fallbackIconUrl,
  };
}
