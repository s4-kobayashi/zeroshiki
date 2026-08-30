"""Bundle the game into one self-contained HTML file that runs from file://.

Why this exists: ES modules and fetch() are both blocked on the file:// origin,
so the served version cannot simply be double-clicked. This script inlines the
CSS, flattens the module graph into a single classic <script>, and embeds every
image as a data: URI, leaving a file that needs no server and no Node.js.

Run:  uv run python tools/build_standalone.py
Out:  zeroshiki.html
"""
from __future__ import annotations

import base64
import json
import mimetypes
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
ASSETS = ROOT / "assets"
ENTRY = "src/main.js"
OUT = ROOT / "zeroshiki.html"

# ---------------------------------------------------------------- ESM parsing
RE_IMPORT_NAMED = re.compile(
    r"^import\s*\{([^}]*)\}\s*from\s*['\"]([^'\"]+)['\"];?\s*$",
    re.MULTILINE | re.DOTALL,
)
RE_IMPORT_NS = re.compile(
    r"^import\s*\*\s*as\s+(\w+)\s+from\s*['\"]([^'\"]+)['\"];?\s*$",
    re.MULTILINE,
)
RE_IMPORT_BARE = re.compile(r"^import\s*['\"]([^'\"]+)['\"];?\s*$", re.MULTILINE)
RE_EXPORT_DECL = re.compile(r"^export\s+(const|let|var|function|class|async function)\s+(\w+)", re.MULTILINE)
RE_EXPORT_LIST = re.compile(r"^export\s*\{([^}]*)\}\s*;?\s*$", re.MULTILINE)
RE_EXPORT_DEFAULT = re.compile(r"^export\s+default\b", re.MULTILINE)
RE_DYNAMIC_IMPORT = re.compile(r"\bimport\s*\(")


def module_id(path: Path) -> str:
    return path.relative_to(ROOT).as_posix()


def resolve(spec: str, importer: Path) -> str:
    if not spec.startswith("."):
        raise SystemExit(f"bare specifier not supported: {spec} (in {importer})")
    target = (importer.parent / spec).resolve()
    if not target.exists():
        raise SystemExit(f"missing module {spec} imported by {module_id(importer)}")
    return module_id(target)


def parse_module(path: Path):
    """Return (deps, transformed_body, exported_pairs)."""
    text = path.read_text(encoding="utf-8")

    if RE_EXPORT_DEFAULT.search(text):
        raise SystemExit(f"{module_id(path)}: `export default` is not supported by this bundler")
    if RE_DYNAMIC_IMPORT.search(text):
        raise SystemExit(f"{module_id(path)}: dynamic import() is not supported by this bundler")

    deps: list[str] = []

    def named(m):
        names, spec = m.group(1), m.group(2)
        dep = resolve(spec, path)
        deps.append(dep)
        parts = []
        for raw in names.split(","):
            raw = raw.strip()
            if not raw:
                continue
            if " as " in raw:
                orig, local = (s.strip() for s in raw.split(" as "))
                parts.append(f"{orig}: {local}")
            else:
                parts.append(raw)
        return "const { " + ", ".join(parts) + " } = __req(" + json.dumps(dep) + ");"

    def namespace(m):
        local, spec = m.group(1), m.group(2)
        dep = resolve(spec, path)
        deps.append(dep)
        return f"const {local} = __req({json.dumps(dep)});"

    def bare(m):
        dep = resolve(m.group(1), path)
        deps.append(dep)
        return f"__req({json.dumps(dep)});"

    text = RE_IMPORT_NS.sub(namespace, text)
    text = RE_IMPORT_NAMED.sub(named, text)
    text = RE_IMPORT_BARE.sub(bare, text)

    # exported name -> local name
    exports: dict[str, str] = {}
    for m in RE_EXPORT_DECL.finditer(text):
        exports[m.group(2)] = m.group(2)
    text = RE_EXPORT_DECL.sub(lambda m: f"{m.group(1)} {m.group(2)}", text)

    def export_list(m):
        for raw in m.group(1).split(","):
            raw = raw.strip()
            if not raw:
                continue
            if " as " in raw:
                local, exported = (s.strip() for s in raw.split(" as "))
                exports[exported] = local
            else:
                exports[raw] = raw
        return ""

    text = RE_EXPORT_LIST.sub(export_list, text)

    leftover = re.search(r"^(import|export)\b", text, re.MULTILINE)
    if leftover:
        line = text[: leftover.start()].count("\n") + 1
        raise SystemExit(f"{module_id(path)}:{line}: unhandled ESM statement: "
                         f"{text.splitlines()[line - 1][:80]}")

    return deps, text, exports


def collect():
    modules = {}
    order: list[str] = []
    visiting: set[str] = set()

    def visit(mid: str, stack: list[str]):
        if mid in modules:
            return
        if mid in visiting:
            cycle = " -> ".join(stack + [mid])
            raise SystemExit(f"import cycle detected: {cycle}")
        visiting.add(mid)
        deps, body, exports = parse_module(ROOT / mid)
        for d in deps:
            visit(d, stack + [mid])
        visiting.discard(mid)
        modules[mid] = (body, exports)
        order.append(mid)

    visit(ENTRY, [])
    return modules, order


# ---------------------------------------------------------------- asset inline
def data_uri(path: Path) -> str:
    mime, _ = mimetypes.guess_type(path.name)
    mime = mime or "application/octet-stream"
    return f"data:{mime};base64," + base64.b64encode(path.read_bytes()).decode("ascii")


def inline_assets():
    manifest = json.loads((ASSETS / "manifest.json").read_text(encoding="utf-8"))
    files = {}
    for entry in manifest.values():
        for key in ("sprite", "portrait", "cutin"):
            rel = entry[key]
            f = ROOT / rel
            if not f.exists():
                raise SystemExit(f"missing asset {rel}; run tools/prep_assets.py first")
            files[rel] = data_uri(f)
    return manifest, files


# ----------------------------------------------------------------------- build
def main() -> int:
    modules, order = collect()
    manifest, files = inline_assets()

    chunks = [
        "(function(){\n'use strict';\nvar __defs={},__cache={};\n"
        "function __req(id){\n"
        "  if(__cache[id]) return __cache[id];\n"
        "  var def=__defs[id];\n"
        "  if(!def) throw new Error('module not bundled: '+id);\n"
        "  var exp=__cache[id]={};\n"
        "  def(exp,__req);\n"
        "  return exp;\n"
        "}\n"
    ]
    for mid in order:
        body, exports = modules[mid]
        binding = "".join(
            "Object.defineProperty(__exp,%s,{enumerable:true,get:function(){return %s;}});\n"
            % (json.dumps(name), local)
            for name, local in exports.items()
        )
        chunks.append(
            "__defs[%s]=function(__exp,__req){\n'use strict';\n%s\n%s};\n"
            % (json.dumps(mid), body, binding)
        )
    chunks.append("__req(%s);\n})();\n" % json.dumps(ENTRY))
    bundle = "".join(chunks)

    inline_js = (
        "window.__INLINE_ASSETS={manifest:"
        + json.dumps(manifest, ensure_ascii=False, separators=(",", ":"))
        + ",files:"
        + json.dumps(files, separators=(",", ":"))
        + "};\n"
    )

    html = (ROOT / "index.html").read_text(encoding="utf-8")
    css = (ROOT / "style.css").read_text(encoding="utf-8")

    html = html.replace(
        '<link rel="stylesheet" href="style.css">',
        "<style>\n" + css + "\n</style>",
    )
    if "<style>" not in html:
        raise SystemExit("stylesheet link not found in index.html; build would ship unstyled")

    # A literal </script> anywhere in the payload would close the tag early.
    # Base64 has no '<', and the sources have none either, but assert it.
    payload = inline_js + bundle
    if "</script" in payload.lower():
        raise SystemExit("payload contains a literal </script>; escaping required")

    script = "<script>\n" + payload + "</script>"
    html_new = html.replace('<script type="module" src="src/main.js"></script>', script)
    if html_new == html:
        raise SystemExit("module script tag not found in index.html; nothing was bundled")

    html_new = html_new.replace(
        "<title>",
        "<!-- Built by tools/build_standalone.py — self-contained, no server required. -->\n<title>",
        1,
    )

    OUT.write_text(html_new, encoding="utf-8")
    size = OUT.stat().st_size
    print(f"modules bundled : {len(order)}")
    print(f"assets embedded : {len(files)}")
    print(f"output          : {OUT} ({size/1048576:.2f} MB)")
    print("load order      : " + " -> ".join(order[:4]) + " ... " + order[-1])
    return 0


if __name__ == "__main__":
    sys.exit(main())
