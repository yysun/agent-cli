# Bundle ripgrep

Developers currently need a second installer to use content search. The standard npm setup should be enough.

- [x] Agent CLI finds code without system rg. Keep ../llm-runtime as the single source and avoid another binary dependency.
- [x] Remove the system installation step and document automatic installation in README.

Supersedes the external ripgrep prerequisite only. No release, global install, shell fallback or live AI. No open decisions.
