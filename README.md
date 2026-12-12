# Yijing Guo · 郭怡静

[Academic homepage](https://yijingguo-june.github.io/) in English and Chinese. GitHub Pages serves the repository root on `main`. Run `python3 -m http.server 8000 --bind 127.0.0.1` here to preview it. The homepage requires no build step.

## Editing the homepage

- Edit the profile, publications and translated strings in `index.html`. Keep the paper's ID stable. The filters use `data-topic="3d"` or `data-topic="video"`.
- For a new paper add its ID and title to `TITLES` in `scripts/update_metrics.py`. Add an official repository to `REPOS` only after verifying it. In the corresponding article, pair its `.repo` and `.stars` links as in PanoVGGT. PVGT links to its public repository without implying that the training code is available.
- The HiQGS link targets [arXiv v1](https://arxiv.org/abs/2610.27604v1) to preserve the version with that title and author list.
- Theme colors, mobile layout and motion preferences are in `styles.css`. The sun and moon switch between dusk and dawn. Only that preference is saved locally. `site.js` handles the switches, filters and metrics. The paper list works without JavaScript.

## Publication metrics

[Refresh publication metrics](https://github.com/YijingGuo-June/YijingGuo-June.github.io/actions/workflows/metrics.yml) is scheduled daily at 02:37 UTC (10:37 Singapore and Shanghai). It can also be run manually from Actions or by pushing changes to the updater, its snapshot or workflow on `main`. The built-in workflow token writes only the data branch. GitHub can delay or disable scheduled runs in inactive repositories. If necessary, re-enable the workflow in Actions and run it once.

- The updater reads the public [Google Scholar profile](https://scholar.google.com/citations?user=EuOmru0AAAAJ&hl=en) and matches records by Scholar ID or a unique normalized full title. The headline citation count is the profile total. Each paper links to its citing works or its Scholar record.
- The GitHub total sums the distinct linked project repositories, including collaborations. Each star count opens the repository’s stargazers. The browser checks the public GitHub API on load.
- The data-only `metrics` branch holds the [daily snapshot](https://raw.githubusercontent.com/YijingGuo-June/YijingGuo-June.github.io/metrics/assets/metrics.json). The page also loads its bundled `assets/metrics.json` and compares the dates per source. Scholar may rate-limit automated access or change its markup. The updater retains previous successful counts and dates and reports a warning in Actions. Unknown counts stay hidden.
- Run `python3 -B -m unittest discover -s scripts` to run the offline tests, or `python3 -B scripts/update_metrics.py` to refresh the bundled snapshot. Both use the Python standard library.

## Sources

- Profile avatar provided by Yijing Guo.
- The PVGT thumbnail shows Figure 1 from the [PVGT paper](https://arxiv.org/abs/2612.03790).
- The PanoVGGT, StateWeaver, and Causal Spatiotemporal State Evolution thumbnails show the complete Figure 1 from the [PanoVGGT](https://arxiv.org/abs/2603.17571), [StateWeaver](https://arxiv.org/abs/2611.34290), and [Causal Spatiotemporal State Evolution](https://arxiv.org/abs/2610.27594) papers.
- The HiQGS thumbnail shows Figure 1, the pipeline diagram from the HiQGS manuscript.
- The AerialGo thumbnail uses the original teaser from the [AerialGo project page](https://zhaofuq.github.io/AerialGo/).
- Internship logos from [Modi Jin’s homepage](https://ghost233lism.github.io/img/assets_header_logo.png) and [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:NIO_logo.svg).
- Dusk and dawn landscapes generated for this homepage using OpenAI ImageGen.
- Inter, [DM Serif Display](https://fonts.google.com/specimen/DM+Serif+Display) and a three-character subset of [Ma Shan Zheng](https://fonts.google.com/specimen/Ma+Shan+Zheng) are self-hosted. See the SIL Open Font License files in `assets/fonts/`.
