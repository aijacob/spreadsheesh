<p align="center">
  <a href="https://aijacob.github.io/spreadsheesh/"><img src="https://raw.githubusercontent.com/aijacob/spreadsheesh/main/assets/banner.png" alt="spreadsheesh: four coloured cells in an Excel sheet become the fields of a home loan calculator on a web page" width="100%"></a>
</p>

<h1 align="center">Turn an Excel spreadsheet into a web calculator</h1>

<p align="center"><b>Drop in an .xlsx file and get a calculator you can put on any website.</b><br>It uses your own formulas and gives the same answers as Excel. No code, no account, nothing uploaded.</p>

<p align="center">
  <a href="https://aijacob.github.io/spreadsheesh/"><img src="https://img.shields.io/badge/convert_a_spreadsheet_now-1238d6?style=for-the-badge" alt="Convert a spreadsheet now"></a>
  <a href="#command-line"><img src="https://img.shields.io/badge/use_the_command_line-14181f?style=for-the-badge" alt="Use the command line"></a>
</p>

<p align="center">
  <a href="https://github.com/aijacob/spreadsheesh/actions/workflows/ci.yml"><img src="https://github.com/aijacob/spreadsheesh/actions/workflows/ci.yml/badge.svg?branch=main" alt="Test status"></a>
  <a href="https://www.npmjs.com/package/spreadsheesh"><img src="https://img.shields.io/npm/v/spreadsheesh?color=14181f" alt="npm version"></a>
  <a href="https://github.com/aijacob/spreadsheesh/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-Apache_2.0-14181f" alt="Apache 2.0 licence"></a>
  <img src="https://img.shields.io/badge/runtime_dependencies-0-14181f" alt="No runtime dependencies">
  <img src="https://img.shields.io/badge/uploads-none-14181f" alt="Nothing is uploaded">
</p>

<p align="center">
  <a href="#try-it">Try it</a> &nbsp;|&nbsp;
  <a href="#what-people-make-with-it">Examples</a> &nbsp;|&nbsp;
  <a href="#put-an-excel-calculator-on-your-website">WordPress and others</a> &nbsp;|&nbsp;
  <a href="#is-it-really-the-same-as-excel">Accuracy</a> &nbsp;|&nbsp;
  <a href="#command-line">Command line</a> &nbsp;|&nbsp;
  <a href="#mcp-server-and-agent-skill">AI agents</a> &nbsp;|&nbsp;
  <a href="#questions">Questions</a>
</p>

![A home loan spreadsheet is dropped on the page and becomes a calculator. Changing the loan length from 25 to 15 years changes the monthly payment from AED 6,501 to AED 9,027.](https://raw.githubusercontent.com/aijacob/spreadsheesh/main/assets/demo.gif)

**spreadsheesh is a free, open source tool that converts an Excel file into a working calculator for a website.** It reads the formulas in your workbook, finds the cells people type into and the cells with the answers, and saves everything as one HTML file that works offline.

- **Same answers:** it recalculates every formula and compares it with the answer saved in your file, before you publish
- **Works anywhere:** WordPress, Elementor, Webflow, Wix or a plain HTML page, on phones and desktops
- **Private:** the conversion happens in your browser, and your spreadsheet never leaves your device
- **More than a page:** the same workbook can be a command, a JavaScript function or an MCP tool for AI agents

## Excel to HTML usually loses the formulas

Every business has a spreadsheet that works out a price, a loan or a commission, and usually one person can use it. Putting it online means losing the formulas, paying every month, or writing it all again.

| Way to put an Excel calculator online | Visitors can type in their own numbers | What it takes |
| --- | :---: | --- |
| Save as a web page in Excel | No, only the last results are kept | Nothing |
| [Embed the workbook from SharePoint or OneDrive for Business](https://support.microsoft.com/en-us/excel/embed-your-excel-workbook-on-your-web-page-or-blog-from-sharepoint-or-onedrive-for-business) | No, embedded workbooks cannot be edited | A public share of the whole file |
| Write it again in JavaScript | Yes | A developer, again after each change |
| A hosted Excel to web service | Yes | Often a monthly plan, and your file on their server |
| **spreadsheesh** | **Yes** | **The .xlsx file you already have** |

## Try it

**In your browser:** open [aijacob.github.io/spreadsheesh](https://aijacob.github.io/spreadsheesh/) and choose a file, or start with one of the three samples. Click any cell to make it an input or a result, then download the calculator or copy the code for your site.

**In a terminal**, with Node 20.12 or newer:

```bash
npx spreadsheesh quote.xlsx
```

```text
Saved quote.html  125 KB
  7 inputs, 4 results, 7 of 7 formulas match what Excel saved
  The hidden sheet Rates is needed: 14 of its cells can be read by anyone who opens the file.
  Left out: Internal costs
```

## What people make with it

![Three finished calculators: a home loan in blue, a website quote with a dark theme, and a freelance day rate in green.](https://raw.githubusercontent.com/aijacob/spreadsheesh/main/assets/calculators.png)

| If your spreadsheet works out | It becomes |
| --- | --- |
| Prices, packages and discounts | A quote calculator or price estimator for customers |
| Loans, interest and instalments | A mortgage, car loan or EMI calculator |
| Savings and payback time | An ROI calculator for a sales page |
| Sales targets and rates | A commission calculator for the team |
| Materials, hours and margins | A job cost estimator that works on a phone |
| Marks and weights | A grade calculator for students |

Dropdown lists, limits, percentages, currencies, dates and number formats come from the workbook. Each calculator also gets:

- **A what-if chart** that shows how the answer moves when one input changes. Click the line to pick a value.
- **A link that remembers** the visitor's numbers, so they can send or print them.
- **Your title, colour and theme**, with dark mode, keyboard and screen reader support, and right-to-left layout for Arabic sheets.
- **A list of what is inside.** You see which cells and hidden sheets travel with it before you publish. Everything the answer does not need stays out.

## Put an Excel calculator on your website

1. Open the [web app](https://aijacob.github.io/spreadsheesh/) and choose your spreadsheet.
2. Press **Copy code for WordPress, Webflow or Wix**.
3. Paste it into a **Custom HTML** block in WordPress, an **HTML** widget in Elementor, an **Embed** in Webflow or Wix, or straight into any page. There is no plugin to install.

The calculator sits in a frame of its own, so it cannot break your site's design and your site cannot break it. Or press **Download** and upload the HTML file like any other page.

## Command line

The Excel to HTML converter, the checker and the calculator in one command. Needs Node 20.12 or newer.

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
<summary><b>Convert Excel formulas to a JavaScript or TypeScript function</b></summary>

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

## MCP server and agent skill

Language models guess at arithmetic. This gives them your real spreadsheet to calculate with. `spreadsheesh mcp` turns a workbook into a tool with named inputs, their limits and units, and the workbook's own formulas do the maths. It can also work backwards from a target.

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

Run `npx spreadsheesh js quote.xlsx`. You get a JavaScript module with a `calculate()` function and TypeScript types. It calculates with the formulas from your workbook, so you do not translate them by hand.

### How do I convert Excel to HTML and keep the formulas working?

Most Excel to HTML converters copy the table with its last values. spreadsheesh keeps the formulas, so the page calculates again whenever someone changes a number.

### How do I make a price calculator from a spreadsheet?

Put the choices in cells with a label next to each one, and the price in a formula cell. Dropdown lists in Excel become dropdown lists on the page, and limits set with Data Validation are kept. Then convert the file. The `website-quote.xlsx` file in [samples](samples) is an example to copy.

### Which Excel functions work?

450 of them. `npx spreadsheesh functions` prints the list. If a result depends on one that is missing, the converter says which cell and stops.

### Does it work with Google Sheets?

Yes. Choose File, Download, Microsoft Excel (.xlsx) in Google Sheets and use that file. Functions that only exist there, such as `QUERY` and `IMPORTRANGE`, do not work.

### Is my spreadsheet uploaded?

No. The page does all the work on your device, and its own security policy blocks every connection. Save the page and it works without internet.

### Can I use it for client work?

Yes. It is under the Apache 2.0 licence, so you can sell what you make with it, and you can remove the credit line.

### Is there a free alternative to SpreadsheetConverter or SpreadsheetWeb?

For calculators, this is one. The paid tools do more in some places:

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

[Apache 2.0](LICENSE), free for personal and commercial use. Made by [Athul Iyju Jacob](https://athuliyjujacob.com). The fonts are Anybody and Hanken Grotesk, both under the SIL Open Font License. Excel is a trademark of Microsoft, which has nothing to do with this project.

**Using spreadsheesh in your own project?** If you share it or something built on it, keep the [NOTICE](https://github.com/aijacob/spreadsheesh/blob/main/NOTICE) file with it, as the licence asks. A visible credit is optional and always welcome:

```md
[![Made with spreadsheesh](https://img.shields.io/badge/made_with-spreadsheesh-14181f)](https://github.com/aijacob/spreadsheesh)
```
