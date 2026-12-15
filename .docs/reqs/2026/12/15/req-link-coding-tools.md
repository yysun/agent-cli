# Link coding tools

Two copies of the same implementation can diverge. The developer wants one local source while testing before release.

- [x] Use a local link to the sibling runtime for both execution and approval. Remove the vendor source and all embedded tool implementation from the CLI bundle.
- [x] Declare ../llm-runtime in package.json, keep the lockfile in sync and preserve CLI behavior. Document sibling installation and release order in README and the build and lifecycle wiki pages.

Supersedes the source-copy arrangement only in coding-workflow. No publication, dependency version change, new tool behavior or blocking questions.
