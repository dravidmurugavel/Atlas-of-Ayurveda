# Contributing

Thank you for helping improve the atlas. There are three kinds of contribution, and the first is the most valuable.

## 1. Data corrections and additions

If a location, period or description is wrong, or you know of a source that belongs here, open an issue with the **Data correction** template. Please include the source (record `id` such as `src-0042`), what is wrong, what it should be, and a reference we can check. See [docs/DATA.md](docs/DATA.md) for how the data is produced; corrections are made in the source spreadsheet and the data is regenerated.

## 2. Bug reports and ideas

Open an issue with the **Bug report** template. Include your browser and OS, and the browser console output if anything is red. For a *security* problem, **do not** open a public issue; follow [SECURITY.md](SECURITY.md).

## 3. Code changes

```bash
git clone https://github.com/dravidmurugavel/atlas-of-ayurveda.git && cd atlas-of-ayurveda
npm ci
git checkout -b my-change
# ... edit ...
npm run bump        # if you changed anything in js/ or css/
npm test
npm run preview     # try it in a browser with the production CSP
```

Before opening a pull request:

- [ ] `npm test` passes, and you added or updated a test where behaviour changed.
- [ ] You ran `npm run bump` if you touched `js/` or `css/` (a test fails otherwise).
- [ ] New dynamic HTML goes through `escapeHtml()`; no inline scripts or `on*=` handlers; no root-absolute paths ([docs/DEVELOPMENT.md](docs/DEVELOPMENT.md#conventions)).
- [ ] If you changed how data is derived, you regenerated `data/atlas.geojson` and the diff is explained in the PR.
- [ ] If you changed colours, you re-measured contrast ([docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md)).
- [ ] You tried the change in a real browser (the unit tests cannot tell you the map renders).

Keep changes focused, and explain *why* in comments and the PR description.

## License of contributions

By contributing you agree your contribution is licensed under the [Apache License 2.0](LICENSE), as described in section 5 of that license.
