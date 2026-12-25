# Contributing to spreadsheesh

Thanks for taking the time to help. Bug reports, fixes, docs and missing Excel functions are all welcome.

## Before you start

- For a wrong answer, open an issue with the formula, the cells it uses and what Excel gives.
- For a new feature or a larger change, open an issue first so we can agree on the approach before you write code.
- Small fixes (typos, docs, obvious bugs) can go straight to a pull request.

## Development setup

```sh
git clone https://github.com/aijacob/spreadsheesh
cd spreadsheesh
npm install
npm test
npm run build   # after changes in src/ or web/, so docs/index.html and src/bundle.js stay in step
```

The commands work the same in PowerShell, Command Prompt, macOS and Linux shells.

## Adding or changing a function

Functions live in `src/fn/`. Each one is a single `def` with its name, the kind of each argument, and what it does. Excel is the judge, including where Excel is odd:

```sh
node scripts/measure.mjs <folder>               # recalculates every workbook in a folder and compares
node scripts/measure.mjs <folder> --only XLOOKUP
npm run fuzz                                    # damaged files and random formulas
```

A wrong number is worse than a missing function. If a case cannot be right, refuse it instead of guessing.

## Pull requests

1. Create a branch from `main`.
2. Add or update tests for the change. Take the expected answer from Excel or Microsoft's documentation.
3. Run the tests locally and make sure they pass.
4. Update the README and CHANGELOG.md if the change is visible to users.
5. Use [Conventional Commits](https://www.conventionalcommits.org/) for commit messages, for example `fix: handle empty config`.

Keep pull requests focused on one change. A maintainer will review it and may ask for changes.

## Code of conduct

This project follows the [Code of Conduct](CODE_OF_CONDUCT.md). By taking part you agree to follow it.
