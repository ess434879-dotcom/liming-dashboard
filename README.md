# LIMING Dashboard

Native Obsidian dashboard plugin for the LIMING vault.

## Current Layout

- `main.js` contains the plugin view, settings tab, and vault queries.
- `src/date.js` contains date, greeting, and countdown helpers.
- `src/tasks.js` contains task parsing, sorting, and grouping.
- `src/paths.js` contains path normalization and exclusion helpers.
- `styles.css` contains all dashboard styling.
- `manifest.json` is the Obsidian plugin manifest.
- `scripts/deploy.mjs` copies the plugin files into the active vault.

The active vault is:

```text
/Users/mengma/Nutstore Files/LIMING
```

Obsidian loads the plugin from:

```text
/Users/mengma/Nutstore Files/LIMING/.obsidian/plugins/liming-dashboard
```

## Workflow

1. Edit files in this directory.
2. Run `npm run check`.
3. Run `npm run diff:installed` to compare with the installed plugin.
4. Run `npm run deploy`.
5. Reload the plugin in Obsidian, or restart Obsidian if needed.

To deploy to another vault:

```bash
OBSIDIAN_VAULT="/path/to/vault" npm run deploy
```

## Version Notes

This dev copy was recovered from the active installed plugin package, version `0.5.0`.
The first continued-development iteration is version `0.6.0`.
The UI refresh iteration is version `0.7.0`.
