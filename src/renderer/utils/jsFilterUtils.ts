import { SQLDialect } from '@codemirror/lang-sql';

/**
 * Lightweight JS-oriented CodeMirror 6 dialect built on existing @codemirror/lang-sql
 * (no extra npm dependency needed) for syntax highlighting in the Y-axis filter function editor.
 */
export const jsFilterDialect = SQLDialect.define({
  keywords: [
    'break',
    'case',
    'catch',
    'const',
    'continue',
    'default',
    'do',
    'else',
    'false',
    'finally',
    'for',
    'function',
    'if',
    'in',
    'instanceof',
    'let',
    'new',
    'null',
    'return',
    'switch',
    'throw',
    'true',
    'try',
    'typeof',
    'undefined',
    'var',
    'while',
  ].join(' '),
  types: [
    'Array',
    'Boolean',
    'Date',
    'JSON',
    'Math',
    'Number',
    'Object',
    'RegExp',
    'String',
  ].join(' '),
  builtin: [
    'Infinity',
    'NaN',
    'index',
    'isFinite',
    'isNaN',
    'parseFloat',
    'parseInt',
    'row',
    'value',
  ].join(' '),
  doubleQuotedStrings: true,
  charSetCasts: false,
  slashComments: true,
  operatorChars: '+-*/%=&|!<>?:^~',
});

interface CompletionOption {
  label: string;
  type?: string;
  detail?: string;
  boost?: number;
}

interface CompletionContextLike {
  pos: number;
  explicit: boolean;
  matchBefore: (re: RegExp) => { from: number; to: number; text: string } | null;
}

const MATH_METHODS = [
  'abs',
  'ceil',
  'floor',
  'round',
  'max',
  'min',
  'pow',
  'sqrt',
  'log',
  'log10',
  'sin',
  'cos',
];

const NUMBER_METHODS = ['isFinite', 'isNaN', 'isInteger', 'parseFloat', 'parseInt'];

const GENERAL_COMPLETIONS: CompletionOption[] = [
  { label: 'value', type: 'variable', detail: '当前 Y 轴值', boost: 100 },
  { label: 'row', type: 'variable', detail: '整行数据对象', boost: 99 },
  { label: 'index', type: 'variable', detail: '数据行索引', boost: 98 },
  { label: 'return', type: 'keyword', detail: '返回数值或 null', boost: 95 },
  { label: 'const', type: 'keyword', boost: 90 },
  { label: 'let', type: 'keyword', boost: 88 },
  { label: 'if', type: 'keyword', boost: 92 },
  { label: 'else', type: 'keyword', boost: 85 },
  { label: 'Number', type: 'class', detail: '转数值', boost: 91 },
  { label: 'Number.isFinite', type: 'function', detail: '是否有限数值', boost: 93 },
  { label: 'Math', type: 'class', detail: '数学函数', boost: 89 },
  { label: 'parseFloat', type: 'function', boost: 84 },
  { label: 'parseInt', type: 'function', boost: 83 },
  { label: 'null', type: 'constant', detail: '丢弃该点', boost: 90 },
  { label: 'undefined', type: 'constant', detail: '丢弃该点', boost: 78 },
  { label: 'NaN', type: 'constant', detail: '丢弃该点', boost: 77 },
  { label: 'true', type: 'constant', boost: 70 },
  { label: 'false', type: 'constant', boost: 70 },
  { label: 'String', type: 'class', boost: 72 },
  { label: 'Boolean', type: 'class', boost: 71 },
  { label: 'try', type: 'keyword', boost: 65 },
  { label: 'catch', type: 'keyword', boost: 64 },
  { label: 'typeof', type: 'keyword', boost: 68 },
];

/**
 * Create an autocomplete source supporting JS keywords, function params (value/row/index),
 * Math./Number. methods, and live row.<columnName> field suggestions.
 */
export function createJsFilterCompletion(columns: string[]) {
  return (context: CompletionContextLike) => {
    const dotMatch = context.matchBefore(/(?:row|Math|Number)\.[a-zA-Z0-9_]*$/);
    if (dotMatch) {
      const dotIdx = dotMatch.text.indexOf('.');
      const target = dotMatch.text.slice(0, dotIdx);
      const from = dotMatch.from + dotIdx + 1;

      if (target === 'row') {
        return {
          from,
          options: columns.map<CompletionOption>((col) => ({
            label: col,
            type: 'property',
            detail: 'column',
            boost: 99,
          })),
          validFor: /^[a-zA-Z0-9_]*$/,
        };
      }
      if (target === 'Math') {
        return {
          from,
          options: MATH_METHODS.map<CompletionOption>((m) => ({
            label: m,
            type: 'function',
            detail: `Math.${m}()`,
            boost: 95,
          })),
          validFor: /^[a-zA-Z0-9_]*$/,
        };
      }
      if (target === 'Number') {
        return {
          from,
          options: NUMBER_METHODS.map<CompletionOption>((m) => ({
            label: m,
            type: 'function',
            detail: `Number.${m}()`,
            boost: 95,
          })),
          validFor: /^[a-zA-Z0-9_]*$/,
        };
      }
    }

    const word = context.matchBefore(/[a-zA-Z_][a-zA-Z0-9_.]*/);
    if (!word && !context.explicit) return null;

    return {
      from: word ? word.from : context.pos,
      options: GENERAL_COMPLETIONS,
      validFor: /^[a-zA-Z0-9_.]*$/,
    };
  };
}

/**
 * Lightweight, safe indentation formatter for the filter function body.
 */
export function formatJsFunctionBody(raw: string): string {
  const normalized = raw.replace(/\r\n/g, '\n').trim();
  if (!normalized) return raw;

  const lines = normalized.split('\n');
  let indentLevel = 0;
  const result: string[] = [];
  let prevBlank = false;

  for (const rawLine of lines) {
    let line = rawLine.trim();
    if (!line) {
      if (!prevBlank && result.length > 0) {
        result.push('');
        prevBlank = true;
      }
      continue;
    }
    prevBlank = false;

    // Preserve comments as-is with current indent
    if (line.startsWith('//') || line.startsWith('/*') || line.startsWith('*')) {
      result.push(`${'  '.repeat(indentLevel)}${line}`);
      continue;
    }

    // Dedent lines starting with closing braces
    if (/^[}\])]/.test(line)) {
      indentLevel = Math.max(0, indentLevel - 1);
    }

    // Light spacing polish outside quotes
    line = line
      .replace(/\bif\(/g, 'if (')
      .replace(/\bfor\(/g, 'for (')
      .replace(/\bwhile\(/g, 'while (')
      .replace(/\)\{/g, ') {');

    result.push(`${'  '.repeat(indentLevel)}${line}`);

    // Adjust indent for next line based on net braces outside quotes/comments
    let opens = 0;
    let closes = 0;
    let inSingle = false;
    let inDouble = false;
    let inTemplate = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      const prev = line[i - 1];
      const next = line[i + 1];
      if (!inSingle && !inDouble && !inTemplate && ch === '/' && next === '/') {
        break;
      }
      if (prev === '\\') continue;
      if (inSingle) {
        if (ch === "'") inSingle = false;
      } else if (inDouble) {
        if (ch === '"') inDouble = false;
      } else if (inTemplate) {
        if (ch === '`') inTemplate = false;
      } else if (ch === "'") {
        inSingle = true;
      } else if (ch === '"') {
        inDouble = true;
      } else if (ch === '`') {
        inTemplate = true;
      } else if (ch === '{') {
        opens += 1;
      } else if (ch === '}') {
        closes += 1;
      }
    }
    const startedWithClose = /^[}\])]/.test(line);
    const effectiveDelta = opens - closes + (startedWithClose ? 1 : 0);
    indentLevel = Math.max(0, indentLevel + effectiveDelta);
  }

  return result.join('\n').trim();
}

export interface JsFilterValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Fast syntax-only validation for the Y-axis filter function (no row iteration).
 */
export function validateFilterFunction(
  code: string,
  isZh: boolean
): JsFilterValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const trimmed = code.trim();

  if (!trimmed) {
    errors.push(
      isZh
        ? '函数体不能为空，请至少返回一个数值或 null'
        : 'Function body cannot be empty; return a number or null'
    );
    return { valid: false, errors, warnings };
  }

  if (!/\breturn\b/.test(trimmed)) {
    warnings.push(
      isZh
        ? '函数体内未检测到 return 语句，所有点将被过滤丢弃'
        : 'No return statement detected; all points will be filtered out'
    );
  }

  try {
    // eslint-disable-next-line no-new-func
    new Function('value', 'row', 'index', code);
  } catch (err) {
    errors.push(
      err instanceof Error
        ? `${isZh ? '语法错误：' : 'Syntax error: '}${err.message}`
        : String(err)
    );
    return { valid: false, errors, warnings };
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
