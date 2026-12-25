// Writes a workbook as a JavaScript module: no dependencies, works in Node, Deno, Bun and browsers.
import { MODULE } from './bundle.js';
import { safeJson } from './html.js';

const line = (s) => String(s).replace(/[\r\n\u2028\u2029]+/g, ' ').replace(/\*\//g, '* /');
const typeOf = (f) => (f.type === 'choice' ? f.options.map((o) => JSON.stringify(o)).join(' | ') : f.type === 'toggle' ? 'boolean' : f.type === 'number' || f.type === 'percent' ? 'number | string' : 'string');
const about = (f) => line(`${f.label}${f.type === 'percent' ? '. 5 means 5%' : f.type === 'date' ? '. YYYY-MM-DD' : f.after ? ` (${f.after})` : f.before ? ` (${f.before})` : ''}`);

export const buildModule = (data) => `// ${line(data.title || 'Calculator')}. Made with spreadsheesh from a spreadsheet: https://github.com/aijacob/spreadsheesh
// calculate({ ${data.inputs.slice(0, 2).map((f) => `${JSON.stringify(f.id)}: ...`).join(', ')} }) returns { ok, results, errors } with ${line(data.outputs.slice(0, 3).map((f) => f.label).join(', '))}
${MODULE.replace(/export\{([^}]*)\};?\s*$/, (_, list) => { const m = /([\w$]+) as Calculator/.exec(list); return `const __Calculator=${m ? m[1] : 'Calculator'};`; })}
const data = JSON.parse(${JSON.stringify(safeJson(data))});
const calculator = new __Calculator(data);
export const title = data.title;
export const inputs = data.inputs.map(({ id, label, type, value, options, min, max }) => ({ id, label, type, value, options, min, max }));
export const outputs = data.outputs.map(({ id, label }) => ({ id, label }));
/** Leave an input out to use the number that was in the spreadsheet. */
export const calculate = (answers = {}) => { const { ok, errors, results } = calculator.run(answers); return { ok, errors, results, ...Object.fromEntries(results.map((r) => [r.id, r.value])) }; };
/** Finds the input that makes a result reach a target, or null. */
export const solve = (result, target, input) => calculator.solve(result, target, input);
export default calculate;
`;
export const buildTypes = (data) => `// Types for the calculator "${line(data.title)}"
export interface Answers {
${data.inputs.map((f) => `  /** ${about(f)} */\n  ${JSON.stringify(f.id)}?: ${typeOf(f)};`).join('\n')}
}
export interface Result { id: string; label: string; value: number | string | boolean | null; text: string | null; error?: string; main?: true }
export interface Answer {
  ok: boolean;
  errors: Record<string, string>;
  results: Result[];
${data.outputs.filter((f) => !['ok', 'errors', 'results'].includes(f.id)).map((f) => `  /** ${about(f)} */\n  ${JSON.stringify(f.id)}?: number | string | boolean | null;`).join('\n')}
}
export declare const title: string;
export declare const inputs: { id: string; label: string; type: string; value: unknown; options?: (string | number | boolean)[]; min?: number; max?: number }[];
export declare const outputs: { id: string; label: string }[];
export declare function calculate(answers?: Answers): Answer;
export declare function solve(result: string, target: number, input: string): number | null;
export default calculate;
`;
