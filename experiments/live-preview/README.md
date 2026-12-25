# Live preview proof of concept (throwaway)

**Not part of the app and not M1 work.** Compares Paged.js and Vivliostyle core as the engine behind a
live, debounced, paginated preview next to a Markdown editor. Results are in
`docs/research/RENDERER-ASSESSMENT.md` section 10.

Design: each render runs in a fresh hidden iframe (`public/frame_*.html`). The visible preview is swapped only
when the new render is complete. A stale render is cancelled by removing its iframe. The editor is a plain Svelte
`<textarea>` (CodeMirror is orthogonal to the engine question).

    npm install && npm run build      # writes public/*.js bundles (git-ignored)
    python3 -m http.server 8765 -d public
    # open http://127.0.0.1:8765/index.html?engine=paged  (or vivliostyle)
    # add &bench=L for the automated benchmark (sizes S, M, L, XL)

`run.py` drives the benchmark in WebKitGTK (Linux only), see the assessment for how it was run.
