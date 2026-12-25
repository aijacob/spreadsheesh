<p align="center">
  <a href="https://aijacob.github.io/spreadsheesh/"><img src="assets/logo.svg" width="340" alt="spreadsheesh"></a>
</p>

<h1 align="center">Turn an Excel spreadsheet into a web calculator</h1>

<p align="center"><b>Drop in an .xlsx file. Get a calculator for your website that gives the same answers as Excel.</b></p>

<p align="center">
  <a href="https://aijacob.github.io/spreadsheesh/"><img src="https://img.shields.io/badge/open_the_web_app-1238d6?style=for-the-badge" alt="Open the web app"></a>
</p>

<p align="center">
  <a href="https://github.com/aijacob/spreadsheesh/actions/workflows/ci.yml"><img src="https://github.com/aijacob/spreadsheesh/actions/workflows/ci.yml/badge.svg?branch=main" alt="Test status"></a>
  <a href="https://github.com/aijacob/spreadsheesh/releases/latest"><img src="https://img.shields.io/github/v/release/aijacob/spreadsheesh?color=14181f" alt="Latest release"></a>
  <a href="https://www.npmjs.com/package/spreadsheesh"><img src="https://img.shields.io/npm/v/spreadsheesh?color=14181f" alt="npm version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-14181f" alt="MIT licence"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/runtime_dependencies-0-14181f" alt="No runtime dependencies"></a>
</p>

<p align="center">
  <a href="#put-it-on-your-website">WordPress and others</a> &nbsp;|&nbsp;
  <a href="#command-line">Command line</a> &nbsp;|&nbsp;
  <a href="#for-ai-agents">AI agents</a> &nbsp;|&nbsp;
  <a href="#is-it-really-the-same-as-excel">Accuracy</a> &nbsp;|&nbsp;
  <a href="#questions">Questions</a>
</p>

![A home loan spreadsheet is dropped on the page and becomes a calculator. Changing the loan length from 25 to 15 years changes the monthly payment from AED 6,501 to AED 9,027.](assets/demo.gif)

**spreadsheesh is a free, open source tool that converts an Excel file into a working calculator for a website.** The result is one HTML file that works offline. There is no account, no server and no monthly fee, and your spreadsheet is never uploaded.

Every business has a spreadsheet that works out a price, a loan, a commission or a quote. Usually one person can use it. This makes it a page anyone can use, and nobody has to write the formulas again in JavaScript.

## Try it

**In your browser:** [aijacob.github.io/spreadsheesh](https://aijacob.github.io/spreadsheesh/). Choose a file, or open one of the three samples. It finds the cells people type into and the cells with the answers. Click any cell to change its choice.

**In a terminal:**

```bash
npx spreadsheesh quote.xlsx
```

```text
Saved quote.html  125 KB
  7 inputs, 4 results, 7 of 7 formulas match what Excel saved
  The hidden sheet Rates is needed: 14 of its cells can be read by anyone who opens the file.
  Left out: Internal costs
```

## What you get

![Three finished calculators: a home loan in blue, a website quote with a dark theme, and a freelance day rate in green.](assets/calculators.png)

- **The same rules as your sheet.** Dropdown lists, limits, percentages, currencies, dates and number formats come from the workbook.
- **A what-if chart.** It shows how the answer changes when one input changes. Click the line to pick a value.
- **A link that remembers.** Visitors can share or print their own numbers.
- **It fits.** Phones, dark mode, keyboard, screen readers, and Arabic and other right-to-left sheets.
- **Your brand.** Choose the title, colour and theme, and switch the credit line off if you like.
- **A list of what is in the file.** You see which cells and hidden sheets travel with the calculator before you publish it. Everything the answer does not need stays out.

## Put it on your website

1. Open the [web app](https://aijacob.github.io/spreadsheesh/) and choose your spreadsheet.
2. Press **Copy code for WordPress, Webflow or Wix**.
3. Paste it into a **Custom HTML** block in WordPress, an **HTML** widget in Elementor, an **Embed** in Webflow or Wix, or straight into any page.

The calculator sits in a frame of its own, so it cannot break your site's design and your site cannot break it. Or press **Download** and upload the HTML file like any other page.

## Command line

Needs Node 20.12 or newer. There is nothing else to install.

```bash
npx spreadsheesh quote.xlsx --title "Get a price" --color "#0b7a3b" --theme auto
npx spreadsheesh quote.xlsx --in C5,C6 --out C21      # choose the cells yourself
npx spreadsheesh quote.xlsx --set "Pages=20" --json   # calculate here, no page
npx spreadsheesh solve quote.xlsx --goal "Total price=21600" --by Pages
npx spreadsheesh check quote.xlsx                     # compare every formula with the saved answers
npx spreadsheesh js quote.xlsx                        # quote.mjs, a function for your own code
```

| Option | What it does |
| --- | --- |
| `--in`, `--out` | Cells people type into, and cells with the answers. Found for you if left out |
| `--main C21` | Which answer is shown big |
| `-o quote.html` | Where to save it. It never replaces a file it did not make, unless you add `--force` |
| `--no-chart`, `--no-credit` | Leave out the chart or the "Made with spreadsheesh" line |
| `--embed` | Also print the code for another website |
| `--set`, `--get`, `--json` | Calculate in the terminal |
| `--anyway` | Build even if a result cannot be trusted |

It exits with 0 when all is well, 1 when `check` finds a difference or `solve` finds no answer, and 2 when something stopped it.

<details>
<summary>Use a spreadsheet as a JavaScript or TypeScript function</summary>

`spreadsheesh js quote.xlsx` writes `quote.mjs` and its types. The file has no dependencies and works in Node, Deno, Bun and browsers.

```js
import { calculate, solve } from './quote.mjs';

calculate({ pages: 20, design: 'Premium' }).total_price;   // 35100
solve('total_price', 21600, 'pages');                      // 20
```

Or use the library:

```js
import { readFile } from 'node:fs/promises';
import { open } from 'spreadsheesh';

const book = open(await readFile('quote.xlsx'));
book.check();                      // every formula against the saved answers
book.report;                       // what a visitor could read, and what cannot be trusted
const html = book.html({ accent: '#0b7a3b', theme: 'auto' });
```

</details>

## For AI agents

Language models guess at arithmetic. This lets them use your real spreadsheet instead. `spreadsheesh mcp` turns a workbook into a tool with named inputs, their limits and units, and the workbook's own formulas do the maths. It can also work backwards from a target.

```json
{
  "mcpServers": {
    "quote": { "command": "npx", "args": ["-y", "spreadsheesh", "mcp", "/path/to/quote.xlsx"] }
  }
}
```

That works in Claude, Cursor, VS Code and other MCP clients. Save the spreadsheet and the next answer uses the new version.

There is also a skill that teaches a coding agent the commands above:

```bash
npx skills add aijacob/spreadsheesh
```

## GitHub Action

Rebuilds the calculator when the spreadsheet changes, and fails if a result no longer matches.

```yaml
- uses: actions/checkout@v7
- uses: aijacob/spreadsheesh@v1.0.0
  with:
    workbook: prices/quote.xlsx
    output: public/quote.html
```

## Is it really the same as Excel?

Check it on your own file. Excel stores its answers next to the formulas, so spreadsheesh recalculates everything and compares. If a result differs, depends on something it cannot calculate, or goes round in a circle, it stops and names the cell. It does not show a number it cannot stand behind.

It has its own formula engine with 450 functions, including `XLOOKUP`, `FILTER`, `LET`, `LAMBDA`, `SUMIFS`, `INDEX`, `PMT`, `XIRR` and `TEXT`. It was measured against answers saved in public workbooks:

| Workbooks | Formulas compared | Same answer |
| --- | --- | --- |
| 305 spreadsheets from a real company, out of the [Enron collection](https://github.com/SheetJS/enron_xls) | 646,013 | 99.97% |
| [IronCalc](https://github.com/ironcalc/IronCalc)'s Excel function tests | 87,137 | 99.3% |
| Test files of ClosedXML, ExcelJS, EPPlus, Excelize, xlnt, calamine and Formualizer | 22,476 | 98.7% |
| Test files of [Apache POI](https://github.com/apache/poi) | 30,730 | 98.2% |
| Test files of PhpSpreadsheet | 2,990 | 98.0% |
| [officelibs corpus](https://github.com/SynthGL/officelibs-corpus), many of them files that broke other programs | 24,051 | 93.6% |

The first row is what normal business spreadsheets look like. Another 143,650 formulas in those files were not compared, mostly because they link to other workbooks. The larger differences we opened there were answers saved without recalculating. In the last row, one file with outdated saved answers causes nearly all of the misses. Repeat it with `node scripts/measure.mjs <folder>`.

52 tests and a browser test that clicks through the pages run on every push, on Linux and Windows.

## Safe with files from strangers

It was attacked before release. 18,000 randomly damaged workbooks and 108,000 random formulas did not crash it. Tiny files that unpack into gigabytes and formulas that never end are stopped. Scripts hidden in cell text, sheet names, dropdowns and number formats stay plain text, even with the browser's protection switched off. Formulas are never turned into code, and `eval` is not used. Found a way around that? See [SECURITY.md](SECURITY.md).

## What it cannot do

- **It cannot keep a secret.** A calculator works without a server, so anyone who looks inside the file can read the formulas and the cells they need. It lists them for you. If your margin must stay private, keep it out of the sheet.
- No macros, pivot tables, data connections or links to other workbooks. If an answer needs one, it says so.
- No `REGEX` functions, complex numbers, `BESSEL` functions or a few rare bond functions yet.
- It makes a calculator, not a copy of your sheet. Charts, pictures and grids where people fill in many rows are left out.
- Old `.xls` files need to be saved as `.xlsx` first.
- It does not collect names or email addresses. Put your own form next to it.

## Questions

### How do I put an Excel calculator on my website?

Open the [web app](https://aijacob.github.io/spreadsheesh/), choose the .xlsx file, check the inputs and results it found, and copy the code into your site. It takes no programming.

### How do I convert Excel formulas to JavaScript?

Run `npx spreadsheesh js file.xlsx`. You get a JavaScript module with a `calculate()` function and TypeScript types. It calculates with the formulas from your workbook, so you do not translate them by hand.

### Does it work with Google Sheets?

Yes. Choose File, Download, Microsoft Excel (.xlsx) in Google Sheets and use that file. Functions that only exist there, such as `QUERY` and `IMPORTRANGE`, do not work.

### Is my spreadsheet uploaded?

No. The page does all the work on your device, and its own security policy blocks every connection. Save the page and it works without internet.

### Can I use it for client work?

Yes. It is under the MIT licence, so you can sell what you make with it, and you can remove the credit line.

### How is it different from other Excel to web tools?

| | spreadsheesh | [SpreadsheetConverter](https://spreadsheetconverter.com/buy/pricelist) | [SpreadsheetWeb](https://spreadsheetweb.com/pricing) |
| --- | --- | --- | --- |
| Price | Free, open source | From $153 a year | Free for one app, then from $30 a month |
| Where it runs | Browser or terminal | Add-in for Excel | Their servers |
| Visitors | No limit | No limit | 300 sessions a month when free, 5,000 on Basic |
| Hides formulas from visitors | No | With its server version | Yes, they stay on the server |
| Collects form entries | No | Yes | Yes |

Details are from their websites in December 2026. If you need logins, a database or secret formulas, a hosted service is the better choice.

## Contributing

```bash
npm install
npm test
npm run build    # writes docs/index.html, the whole web app in one file
```

The best bug report is a formula that gives a different answer from Excel. Please make a small example instead of attaching a private workbook, because issues are public.

If it saved you from rebuilding a spreadsheet by hand, a star helps other people find it.

## Licence

[MIT](LICENSE), free for personal and commercial use. Made by [Athul Iyju Jacob](https://athuliyjujacob.com). The fonts are Anybody and Hanken Grotesk, both under the SIL Open Font License. Excel is a trademark of Microsoft, which has nothing to do with this project.
