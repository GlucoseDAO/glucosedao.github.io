# GlucoseDAO website

Live website: https://glucosedao.github.io/

The current website is a buildless static site in `site/`:

- `index.html`: content and layout (includes an auto-synced "Latest from the blog" strip)
- `style.css` and `blog.css`: responsive styling for the landing page and development blog
- `script.js`: forecast horizon selector and compact navigation
- `blog/`: generated chronological blog index (`index.html`), permanent post pages (`<slug>/index.html`), and RSS 2.0 feed (`feed.xml`)
- `assets/`: logo, application and study screenshots, team portraits, video thumbnails, and optimized WebP/JPEG blog visuals (`assets/blog/`)

To edit or add a blog post, update `src/blog/posts.json` and run:

```bash
bun run blog:build && bun run blog:check
```

To preview locally, run `python3 -m http.server 4173 --directory site` and open http://localhost:4173/.

Commits to `main` that change `site/` or the deployment workflow automatically deploy through GitHub Pages. No Node build or package installation is required.

The previous VitePress sources remain in `docs/` for reference and in Git history. They are not included in the current Pages deployment.

## Content and images

Product features and installation instructions follow the [GlucoWatch repository](https://github.com/GlucoseDAO/glucowatch). Direct APK links are pinned to release v0.1.13; the site also links to the latest release and the Obtainium installation guide. Update the pinned links and version text together when publishing a newer release.

The phone, watch and report screenshots use synthetic demo data. The Sugar Sugar screenshot comes from a local example game in the study interface. No participant was enrolled or consent submitted to create it.

The team and advisory-board names follow the supplied 2026 project deck, with role descriptions from the project materials. Existing public team portraits and presentation thumbnails are retained from this repository.

The BGI Nexus acknowledgement links to the [funder's project listing](https://bginexus.io/sponsored-projects/glucosedao). The open-source initiative and startup in development are described separately, without promising that all future commercial work will be open source.

Research figures describe a local MetaboNet development benchmark, not clinical validation or an external competition ranking. The expandable explanation on the site names the model, population and evaluation context.

The portraits of Nikolay Usanov and Alex Karmazin come from their named profiles on the [Longevity Genie team page](https://longevity-genie.github.io/about_us.html). Their team cards link to the LinkedIn profiles supplied by the project owner. The hero uses actual GlucoPhone and GlucoWatch screenshots with synthetic demo data.

The Azuga 21k activity report is a real GlucoPhone-generated report supplied by the project owner for this website. It is labelled separately from the synthetic application screenshots. The report distinguishes calculated basal estimates from independently measured delivery.
