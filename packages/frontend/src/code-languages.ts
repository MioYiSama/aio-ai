import batch from "@iconify-icons/vscode-icons/file-type-bat";
import c from "@iconify-icons/vscode-icons/file-type-c";
import clojure from "@iconify-icons/vscode-icons/file-type-clojure";
import cmake from "@iconify-icons/vscode-icons/file-type-cmake";
import cpp from "@iconify-icons/vscode-icons/file-type-cpp";
import csharp from "@iconify-icons/vscode-icons/file-type-csharp";
import css from "@iconify-icons/vscode-icons/file-type-css";
import dart from "@iconify-icons/vscode-icons/file-type-dartlang";
import diff from "@iconify-icons/vscode-icons/file-type-diff";
import docker from "@iconify-icons/vscode-icons/file-type-docker";
import elixir from "@iconify-icons/vscode-icons/file-type-elixir";
import fsharp from "@iconify-icons/vscode-icons/file-type-fsharp";
import go from "@iconify-icons/vscode-icons/file-type-go";
import graphql from "@iconify-icons/vscode-icons/file-type-graphql";
import haskell from "@iconify-icons/vscode-icons/file-type-haskell";
import html from "@iconify-icons/vscode-icons/file-type-html";
import ini from "@iconify-icons/vscode-icons/file-type-ini";
import java from "@iconify-icons/vscode-icons/file-type-java";
import js from "@iconify-icons/vscode-icons/file-type-js";
import json from "@iconify-icons/vscode-icons/file-type-json";
import julia from "@iconify-icons/vscode-icons/file-type-julia";
import kotlin from "@iconify-icons/vscode-icons/file-type-kotlin";
import less from "@iconify-icons/vscode-icons/file-type-less";
import lua from "@iconify-icons/vscode-icons/file-type-lua";
import makefile from "@iconify-icons/vscode-icons/file-type-makefile";
import markdown from "@iconify-icons/vscode-icons/file-type-markdown";
import mermaid from "@iconify-icons/vscode-icons/file-type-mermaid";
import objectivec from "@iconify-icons/vscode-icons/file-type-objectivec";
import php from "@iconify-icons/vscode-icons/file-type-php";
import powershell from "@iconify-icons/vscode-icons/file-type-powershell";
import protobuf from "@iconify-icons/vscode-icons/file-type-protobuf";
import python from "@iconify-icons/vscode-icons/file-type-python";
import r from "@iconify-icons/vscode-icons/file-type-r";
import jsx from "@iconify-icons/vscode-icons/file-type-reactjs";
import tsx from "@iconify-icons/vscode-icons/file-type-reactts";
import ruby from "@iconify-icons/vscode-icons/file-type-ruby";
import rust from "@iconify-icons/vscode-icons/file-type-rust";
import scala from "@iconify-icons/vscode-icons/file-type-scala";
import scss from "@iconify-icons/vscode-icons/file-type-scss";
import shell from "@iconify-icons/vscode-icons/file-type-shell";
import sql from "@iconify-icons/vscode-icons/file-type-sql";
import svelte from "@iconify-icons/vscode-icons/file-type-svelte";
import swift from "@iconify-icons/vscode-icons/file-type-swift";
import tex from "@iconify-icons/vscode-icons/file-type-tex";
import text from "@iconify-icons/vscode-icons/file-type-text";
import toml from "@iconify-icons/vscode-icons/file-type-toml";
import ts from "@iconify-icons/vscode-icons/file-type-typescript";
import vue from "@iconify-icons/vscode-icons/file-type-vue";
import wasm from "@iconify-icons/vscode-icons/file-type-wasm";
import xml from "@iconify-icons/vscode-icons/file-type-xml";
import yaml from "@iconify-icons/vscode-icons/file-type-yaml";
import zsh from "@iconify-icons/vscode-icons/file-type-zsh";

const codeLanguages: Record<string, [label: string, icon: typeof text]> = {
  bash: ["Bash", shell],
  batch: ["Batch", batch],
  c: ["C", c],
  clojure: ["Clojure", clojure],
  cmake: ["CMake", cmake],
  cpp: ["C++", cpp],
  csharp: ["C#", csharp],
  css: ["CSS", css],
  dart: ["Dart", dart],
  diff: ["Diff", diff],
  dockerfile: ["Dockerfile", docker],
  elixir: ["Elixir", elixir],
  fsharp: ["F#", fsharp],
  go: ["Go", go],
  graphql: ["GraphQL", graphql],
  haskell: ["Haskell", haskell],
  html: ["HTML", html],
  ini: ["INI", ini],
  java: ["Java", java],
  js: ["JavaScript", js],
  json: ["JSON", json],
  jsx: ["JSX", jsx],
  julia: ["Julia", julia],
  kotlin: ["Kotlin", kotlin],
  latex: ["LaTeX", tex],
  less: ["Less", less],
  lua: ["Lua", lua],
  makefile: ["Makefile", makefile],
  markdown: ["Markdown", markdown],
  mermaid: ["Mermaid", mermaid],
  objectivec: ["Objective-C", objectivec],
  php: ["PHP", php],
  powershell: ["PowerShell", powershell],
  protobuf: ["Protocol Buffers", protobuf],
  python: ["Python", python],
  r: ["R", r],
  ruby: ["Ruby", ruby],
  rust: ["Rust", rust],
  scala: ["Scala", scala],
  scss: ["SCSS", scss],
  shell: ["Shell", shell],
  sql: ["SQL", sql],
  svelte: ["Svelte", svelte],
  swift: ["Swift", swift],
  toml: ["TOML", toml],
  ts: ["TypeScript", ts],
  tsx: ["TSX", tsx],
  vue: ["Vue", vue],
  wat: ["WebAssembly", wasm],
  xml: ["XML", xml],
  yaml: ["YAML", yaml],
  zsh: ["Zsh", zsh],
};

const iconUrls = new WeakMap<typeof text, string>();

function iconUrl(icon: typeof text) {
  const cached = iconUrls.get(icon);
  if (cached !== undefined) return cached;
  // An image keeps SVG gradient and mask IDs local to each icon.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${icon.width ?? 16} ${icon.height ?? 16}">${icon.body}</svg>`;
  const url = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  iconUrls.set(icon, url);
  return url;
}

export function describeCodeLanguage(language: string | undefined, normalized: string) {
  const written = language?.trim();
  const key = written?.toLowerCase() ?? "";
  const description = Object.hasOwn(codeLanguages, key)
    ? codeLanguages[key]
    : Object.hasOwn(codeLanguages, normalized)
      ? codeLanguages[normalized]
      : undefined;
  return {
    label: description?.[0] ?? (written || undefined),
    icon: iconUrl(description?.[1] ?? text),
  };
}
