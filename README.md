# Yijing Guo · 郭怡静

[Academic homepage](https://yijingguo-june.github.io/) in English and Chinese. GitHub Pages serves the repository root on `main`. Run `python3 -m http.server 8000 --bind 127.0.0.1` here to preview it. The homepage requires no build step.

## Editing the homepage

Edit the bilingual text and publication links in `index.html`. Each publication ID matches a key in `TITLES` in `scripts/update_metrics.py`. Include a `.cites` link to the Scholar record. For verified project repositories, add the repository to `REPOS` and a `.stars` link to the repository. The initial HTML contains a fallback for browsers without JavaScript.

## Publication metrics

[Refresh publication metrics](https://github.com/YijingGuo-June/YijingGuo-June.github.io/actions/workflows/metrics.yml) is scheduled daily at 02:37 UTC (10:37 Singapore and Shanghai). It can also be run manually from Actions or by pushing changes to the updater, its snapshot or workflow on `main`. The built-in workflow token writes only the data branch. GitHub can delay or disable scheduled runs in inactive repositories. If necessary, re-enable the workflow in Actions and run it once.

- The updater reads the public [Google Scholar profile](https://scholar.google.com/citations?user=EuOmru0AAAAJ&hl=en) and matches records by Scholar ID or a unique normalized full title. Each paper links to its citing works or its Scholar record.
- Each star count links to the corresponding project repository. The browser checks the public GitHub API on load.
- The data-only `metrics` branch holds the [daily snapshot](https://raw.githubusercontent.com/YijingGuo-June/YijingGuo-June.github.io/metrics/assets/metrics.json). The page also loads its bundled `assets/metrics.json` and compares the dates per source. Scholar may rate-limit automated access or change its markup. The updater retains previous successful counts and dates and reports a warning in Actions. Unknown counts stay hidden.
- Run `python3 -B -m unittest discover -s scripts` to run the offline tests, or `python3 -B scripts/update_metrics.py` to refresh the bundled snapshot. Both use the Python standard library.

## Sources

- Profile avatar provided by Yijing Guo.
- The PVGT thumbnail shows Figure 1 from the [PVGT paper](https://arxiv.org/abs/2612.03790).
- The PanoVGGT, StateWeaver, and Causal Spatiotemporal State Evolution thumbnails show the complete Figure 1 from the [PanoVGGT](https://arxiv.org/abs/2603.17571), [StateWeaver](https://arxiv.org/abs/2611.34290), and [Causal Spatiotemporal State Evolution](https://arxiv.org/abs/2610.27594) papers.
- The HiQGS thumbnail shows Figure 1, the pipeline diagram from the HiQGS manuscript.
- The AerialGo thumbnail uses the original teaser from the [AerialGo project page](https://zhaofuq.github.io/AerialGo/).
- Internship logos from [Modi Jin’s homepage](https://ghost233lism.github.io/img/assets_header_logo.png) and [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:NIO_logo.svg).
- Visual references are [Jin Modi’s homepage](https://ghost233lism.github.io/) and [Fuqiang Zhao’s homepage](https://zhaofuq.github.io/).
- The Inter font license is in `assets/fonts/inter-OFL.txt`.
