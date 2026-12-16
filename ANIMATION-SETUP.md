# Animation notes

This profile uses self-contained SVG assets with native SVG SMIL animations (animated text/lines, rotating identity mark, pulsing nodes, and an animated engineering-city motif). GitHub renders these as images; JavaScript is not required.

## Enable the contribution snake

1. Push this repository's `main` branch to GitHub.
2. Open **Settings → Actions → General** and ensure workflows are allowed.
3. Open **Actions → Generate contribution snake → Run workflow**.
4. After the workflow succeeds, it publishes the generated SVGs to the `output` branch.
5. To display it, add this block to README under GitHub Telemetry:

```md
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Charan31106/Charan31106/output/github-contribution-grid-snake-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/Charan31106/Charan31106/output/github-contribution-grid-snake.svg" />
    <img alt="GitHub contribution snake" src="https://raw.githubusercontent.com/Charan31106/Charan31106/output/github-contribution-grid-snake.svg" />
  </picture>
</p>
```

The workflow runs daily after its first successful run. If your default branch is not `main`, update the workflow trigger accordingly.
