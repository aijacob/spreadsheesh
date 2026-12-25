# Security

spreadsheesh opens files from other people, so it treats every workbook as hostile.

- Formulas are read and calculated by its own engine. They are never turned into code, and `eval` is not used anywhere.
- It has no runtime dependencies, makes no network requests, and does not follow links in a workbook. Macros are never read.
- The web app and every calculator carry a security policy that allows one script, by its fingerprint, and blocks all connections.
- There are limits on unpacked size, number of formulas and calculating time.
- Text from a workbook is cleaned of control characters before it reaches a terminal or an AI agent, and is marked as data for the agent.

**What visitors can see:** a calculator works without a server, so its formulas and the cells they need are inside the HTML file. The tool lists them before you publish, hidden sheets included. Do not put a number you must keep secret into a web page.

If you find a workbook that makes it hang, crash, run anything or give a wrong answer without saying so, please report it privately: use **Report a vulnerability** under the Security tab, or write to aijacob@oldport.ae. Please don't open a public issue for it.

Only the latest release gets fixes. Calculators you have already published keep the engine they were made with, so build them again after a security update.
