import { SQLDialect } from '@codemirror/lang-sql';
import { formatCql } from './dataUtils';

export const CQL_SCALAR_TYPES = [
  'ascii',
  'bigint',
  'blob',
  'boolean',
  'counter',
  'date',
  'decimal',
  'double',
  'duration',
  'float',
  'inet',
  'int',
  'smallint',
  'text',
  'time',
  'timestamp',
  'timeuuid',
  'tinyint',
  'uuid',
  'varchar',
  'varint',
] as const;

export const CQL_COLLECTION_TYPES = [
  'list',
  'set',
  'map',
  'tuple',
  'frozen',
  'vector',
] as const;

export const CQL_ALL_TYPES = [
  ...CQL_SCALAR_TYPES,
  ...CQL_COLLECTION_TYPES,
] as const;

const SCALAR_TYPE_SET = new Set<string>(CQL_SCALAR_TYPES);

/**
 * Custom CodeMirror 6 SQLDialect tailored for Apache Cassandra CQL DDL & DML.
 * Provides keyword and data-type syntax highlighting and autocomplete.
 */
export const cqlDialect = SQLDialect.define({
  keywords: [
    'add',
    'allow',
    'alter',
    'and',
    'apply',
    'as',
    'asc',
    'batch',
    'begin',
    'bloom_filter_fp_chance',
    'by',
    'caching',
    'cdc',
    'clustering',
    'comment',
    'compact',
    'compaction',
    'compression',
    'contains',
    'crc_check_chance',
    'create',
    'custom',
    'default_time_to_live',
    'delete',
    'desc',
    'distinct',
    'drop',
    'durable_writes',
    'exists',
    'false',
    'filtering',
    'from',
    'gc_grace_seconds',
    'group',
    'if',
    'in',
    'index',
    'insert',
    'into',
    'is',
    'key',
    'keys',
    'keyspace',
    'limit',
    'materialized',
    'max_index_interval',
    'memtable_flush_period_in_ms',
    'min_index_interval',
    'not',
    'null',
    'on',
    'options',
    'order',
    'primary',
    'rename',
    'replication',
    'select',
    'set',
    'speculative_retry',
    'static',
    'storage',
    'table',
    'to',
    'true',
    'truncate',
    'ttl',
    'type',
    'update',
    'use',
    'using',
    'values',
    'view',
    'where',
    'with',
  ].join(' '),
  types: CQL_ALL_TYPES.join(' '),
  builtin: [
    'now',
    'uuid',
    'minTimeuuid',
    'maxTimeuuid',
    'currentTimestamp',
    'currentDate',
    'currentTime',
    'currentTimeUUID',
    'toDate',
    'toTimestamp',
    'toUnixTimestamp',
    'count',
    'avg',
    'min',
    'max',
    'sum',
    'token',
    'writetime',
    'ttl',
  ].join(' '),
  doubleQuotedStrings: false,
  charSetCasts: false,
  operatorChars: '*+-/<>=!?:',
  slashComments: true,
  doubleDollarQuotedStrings: true,
});

export interface CqlValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Strip comments while preserving string literals and newlines for accurate checks.
 */
function stripComments(sql: string): { text: string; unclosedBlockComment: boolean } {
  let out = '';
  let i = 0;
  let inSingle = false;
  let inDouble = false;
  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (inSingle) {
      out += ch;
      if (ch === "'" && next === "'") {
        out += next;
        i += 2;
        continue;
      }
      if (ch === "'") inSingle = false;
      i += 1;
      continue;
    }

    if (inDouble) {
      out += ch;
      if (ch === '"' && next === '"') {
        out += next;
        i += 2;
        continue;
      }
      if (ch === '"') inDouble = false;
      i += 1;
      continue;
    }

    if (ch === '-' && next === '-') {
      while (i < sql.length && sql[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < sql.length && sql[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      const end = sql.indexOf('*/', i + 2);
      if (end === -1) {
        return { text: out, unclosedBlockComment: true };
      }
      i = end + 2;
      out += ' ';
      continue;
    }

    if (ch === "'") inSingle = true;
    else if (ch === '"') inDouble = true;

    out += ch;
    i += 1;
  }
  return { text: out, unclosedBlockComment: false };
}

/**
 * Split a string by top-level commas, respecting (), <>, '', "".
 */
function splitTopLevelCommas(input: string): string[] {
  const parts: string[] = [];
  let current = '';
  let paren = 0;
  let angle = 0;
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    const next = input[i + 1];

    if (inSingle) {
      current += ch;
      if (ch === "'" && next === "'") {
        current += next;
        i += 1;
      } else if (ch === "'") {
        inSingle = false;
      }
      continue;
    }
    if (inDouble) {
      current += ch;
      if (ch === '"' && next === '"') {
        current += next;
        i += 1;
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }

    if (ch === "'") {
      inSingle = true;
      current += ch;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      current += ch;
      continue;
    }
    if (ch === '(') paren += 1;
    else if (ch === ')') paren = Math.max(0, paren - 1);
    else if (ch === '<') angle += 1;
    else if (ch === '>') angle = Math.max(0, angle - 1);
    else if (ch === ',' && paren === 0 && angle === 0) {
      const trimmed = current.trim();
      if (trimmed) parts.push(trimmed);
      current = '';
      continue;
    }
    current += ch;
  }
  const tail = current.trim();
  if (tail) parts.push(tail);
  return parts;
}

/**
 * Find the matching closing parenthesis index for `openIdx`.
 */
function findMatchingParen(input: string, openIdx: number): number {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;

  for (let i = openIdx; i < input.length; i += 1) {
    const ch = input[i];
    const next = input[i + 1];
    if (inSingle) {
      if (ch === "'" && next === "'") i += 1;
      else if (ch === "'") inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '"' && next === '"') i += 1;
      else if (ch === '"') inDouble = false;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function normalizeIdent(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    return trimmed.slice(1, -1).replace(/""/g, '"');
  }
  return trimmed;
}

function isValidIdentToken(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.length > 2;
  }
  return /^[a-zA-Z][a-zA-Z0-9_]*$/.test(trimmed);
}

/**
 * Validate a CQL column type expression (scalar, collection, frozen, tuple, vector, or potential UDT).
 */
function inspectCqlType(
  rawType: string
): { kind: 'ok' | 'udt' | 'error'; isCounter: boolean; reason?: string } {
  const cleaned = rawType.replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return { kind: 'error', isCounter: false, reason: '缺少数据类型' };
  }
  const lower = cleaned.toLowerCase();

  if (SCALAR_TYPE_SET.has(lower)) {
    return { kind: 'ok', isCounter: lower === 'counter' };
  }

  const genericMatch = cleaned.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*<([\s\S]+)>$/);
  if (genericMatch) {
    const wrapper = genericMatch[1].toLowerCase();
    const inner = genericMatch[2].trim();
    const innerParts = splitTopLevelCommas(inner);

    if (wrapper === 'frozen' || wrapper === 'list' || wrapper === 'set') {
      if (innerParts.length !== 1) {
        return {
          kind: 'error',
          isCounter: false,
          reason: `${wrapper}<...> 需要且仅需要 1 个类型参数`,
        };
      }
      const sub = inspectCqlType(innerParts[0]);
      if (sub.kind === 'error') return sub;
      return { kind: sub.kind, isCounter: false };
    }

    if (wrapper === 'map') {
      if (innerParts.length !== 2) {
        return {
          kind: 'error',
          isCounter: false,
          reason: 'map<K, V> 需要 2 个类型参数',
        };
      }
      const k = inspectCqlType(innerParts[0]);
      if (k.kind === 'error') return k;
      const v = inspectCqlType(innerParts[1]);
      if (v.kind === 'error') return v;
      return { kind: k.kind === 'udt' || v.kind === 'udt' ? 'udt' : 'ok', isCounter: false };
    }

    if (wrapper === 'tuple') {
      if (innerParts.length < 1) {
        return {
          kind: 'error',
          isCounter: false,
          reason: 'tuple<...> 至少需要 1 个类型参数',
        };
      }
      let hasUdt = false;
      for (const part of innerParts) {
        const sub = inspectCqlType(part);
        if (sub.kind === 'error') return sub;
        if (sub.kind === 'udt') hasUdt = true;
      }
      return { kind: hasUdt ? 'udt' : 'ok', isCounter: false };
    }

    if (wrapper === 'vector') {
      if (innerParts.length !== 2 || !/^\d+$/.test(innerParts[1].trim())) {
        return {
          kind: 'error',
          isCounter: false,
          reason: 'vector<type, dim> 需要数据类型和正整数维度',
        };
      }
      const sub = inspectCqlType(innerParts[0]);
      if (sub.kind === 'error') return sub;
      return { kind: sub.kind, isCounter: false };
    }

    return {
      kind: 'error',
      isCounter: false,
      reason: `未知的集合/复合类型 "${genericMatch[1]}"`,
    };
  }

  // Could be a user-defined type (UDT) if valid identifier (optionally keyspace.type)
  if (/^("?[a-zA-Z_][a-zA-Z0-9_]*"?\.)?"?[a-zA-Z_][a-zA-Z0-9_]*"?$/.test(cleaned)) {
    return { kind: 'udt', isCounter: false };
  }

  return {
    kind: 'error',
    isCounter: false,
    reason: `无效的数据类型表达式 "${cleaned}"`,
  };
}

/**
 * Format a CREATE TABLE CQL statement cleanly with indentation and uppercase keywords.
 */
export function formatCreateTableCql(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return raw;

  const { text, unclosedBlockComment } = stripComments(trimmed);
  if (unclosedBlockComment) return raw;

  const withoutSemi = text.trim().replace(/;+\s*$/, '').trim();
  const headerMatch = withoutSemi.match(
    /^CREATE\s+TABLE\s+(?:(IF\s+NOT\s+EXISTS)\s+)?((?:"[^"]+"|[a-zA-Z][a-zA-Z0-9_]*)(?:\s*\.\s*(?:"[^"]+"|[a-zA-Z][a-zA-Z0-9_]*))?)\s*\(/i
  );

  if (!headerMatch) {
    return formatCql(trimmed);
  }

  const ifNotExists = headerMatch[1] ? 'IF NOT EXISTS ' : '';
  const tableName = headerMatch[2].replace(/\s*\.\s*/g, '.');
  const openIdx = withoutSemi.indexOf('(');
  const closeIdx = findMatchingParen(withoutSemi, openIdx);
  if (closeIdx === -1) {
    return trimmed;
  }

  const body = withoutSemi.slice(openIdx + 1, closeIdx);
  const trailing = withoutSemi.slice(closeIdx + 1).trim();
  const items = splitTopLevelCommas(body);

  const formattedItems = items.map((item) => {
    const clean = item.replace(/\s+/g, ' ').trim();
    if (/^PRIMARY\s+KEY\s*\(/i.test(clean)) {
      const pkOpen = clean.indexOf('(');
      const pkClose = findMatchingParen(clean, pkOpen);
      const pkInner =
        pkClose !== -1
          ? clean
              .slice(pkOpen + 1, pkClose)
              .replace(/\s*,\s*/g, ', ')
              .replace(/\(\s+/g, '(')
              .replace(/\s+\)/g, ')')
              .trim()
          : clean.slice(pkOpen + 1).trim();
      return `PRIMARY KEY (${pkInner})`;
    }

    // Column definition: name type [STATIC] [PRIMARY KEY]
    const colMatch = clean.match(/^("[^"]+"|\S+)\s+([\s\S]+)$/);
    if (!colMatch) return clean;
    const colName = colMatch[1];
    let rest = colMatch[2]
      .replace(/\s*<\s*/g, '<')
      .replace(/\s*>\s*/g, '>')
      .replace(/\s*,\s*/g, ', ')
      .trim();

    rest = rest
      .replace(/\bprimary\s+key\b/gi, 'PRIMARY KEY')
      .replace(/\bstatic\b/gi, 'STATIC');

    return `${colName} ${rest}`;
  });

  let result = `CREATE TABLE ${ifNotExists}${tableName} (\n`;
  result += formattedItems.map((line) => `  ${line}`).join(',\n');
  result += '\n)';

  if (trailing) {
    const withMatch = trailing.match(/^WITH\s+([\s\S]+)$/i);
    if (withMatch) {
      const optionsBody = withMatch[1].trim();
      // Split WITH options on top-level AND keywords outside quotes/braces
      const options: string[] = [];
      let current = '';
      let brace = 0;
      let paren = 0;
      let inSingle = false;
      let inDouble = false;

      for (let i = 0; i < optionsBody.length; i += 1) {
        const ch = optionsBody[i];
        const next = optionsBody[i + 1];
        if (inSingle) {
          current += ch;
          if (ch === "'" && next === "'") {
            current += next;
            i += 1;
          } else if (ch === "'") inSingle = false;
          continue;
        }
        if (inDouble) {
          current += ch;
          if (ch === '"' && next === '"') {
            current += next;
            i += 1;
          } else if (ch === '"') inDouble = false;
          continue;
        }
        if (ch === "'") {
          inSingle = true;
          current += ch;
          continue;
        }
        if (ch === '"') {
          inDouble = true;
          current += ch;
          continue;
        }
        if (ch === '{') brace += 1;
        else if (ch === '}') brace = Math.max(0, brace - 1);
        else if (ch === '(') paren += 1;
        else if (ch === ')') paren = Math.max(0, paren - 1);

        if (brace === 0 && paren === 0) {
          const slice = optionsBody.slice(i);
          const andMatch = slice.match(/^\s+AND\s+/i);
          if (andMatch && current.trim()) {
            options.push(current.trim());
            current = '';
            i += andMatch[0].length - 1;
            continue;
          }
        }
        current += ch;
      }
      if (current.trim()) options.push(current.trim());

      const formattedOptions = options.map((opt) =>
        opt
          .replace(/\bclustering\s+order\s+by\b/gi, 'CLUSTERING ORDER BY')
          .replace(/\basc\b/gi, 'ASC')
          .replace(/\bdesc\b/gi, 'DESC')
          .replace(/\s+/g, ' ')
          .trim()
      );
      result += `\nWITH ${formattedOptions.join('\n  AND ')}`;
    } else {
      result += `\n${trailing}`;
    }
  }

  return `${result};`;
}

/**
 * Validate a CREATE TABLE CQL statement against Apache Cassandra rules.
 */
export function validateCreateTableCql(
  raw: string,
  isZh: boolean
): CqlValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const trimmed = raw.trim();

  if (!trimmed) {
    errors.push(isZh ? '请输入 CREATE TABLE 语句' : 'Please enter a CREATE TABLE statement');
    return { valid: false, errors, warnings };
  }

  const { text, unclosedBlockComment } = stripComments(trimmed);
  if (unclosedBlockComment) {
    errors.push(isZh ? '存在未闭合的 /* ... */ 注释' : 'Unclosed /* ... */ block comment');
    return { valid: false, errors, warnings };
  }

  // Check quotes & bracket balance
  let inSingle = false;
  let inDouble = false;
  let parenDepth = 0;
  let angleDepth = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];
    if (inSingle) {
      if (ch === "'" && next === "'") i += 1;
      else if (ch === "'") inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '"' && next === '"') i += 1;
      else if (ch === '"') inDouble = false;
      continue;
    }
    if (ch === "'") inSingle = true;
    else if (ch === '"') inDouble = true;
    else if (ch === '(') parenDepth += 1;
    else if (ch === ')') {
      parenDepth -= 1;
      if (parenDepth < 0) {
        errors.push(isZh ? '存在多余的右括号 ")"' : 'Unexpected closing parenthesis ")"');
        parenDepth = 0;
      }
    } else if (ch === '<') angleDepth += 1;
    else if (ch === '>') {
      angleDepth -= 1;
      if (angleDepth < 0) {
        errors.push(isZh ? '存在多余的右尖括号 ">"' : 'Unexpected closing bracket ">"');
        angleDepth = 0;
      }
    }
  }
  if (inSingle) {
    errors.push(isZh ? "存在未闭合的单引号字符串 '" : "Unclosed single-quoted string literal '");
  }
  if (inDouble) {
    errors.push(isZh ? '存在未闭合的双引号标识符 "' : 'Unclosed double-quoted identifier "');
  }
  if (parenDepth > 0) {
    errors.push(
      isZh
        ? `括号未闭合，缺少 ${parenDepth} 个 ")"`
        : `Unbalanced parentheses: missing ${parenDepth} ")"`
    );
  }
  if (angleDepth > 0) {
    errors.push(
      isZh
        ? `类型尖括号未闭合，缺少 ${angleDepth} 个 ">"`
        : `Unbalanced angle brackets: missing ${angleDepth} ">"`
    );
  }

  const normalized = text.trim();
  const hasSemi = normalized.endsWith(';');
  const bodyNoSemi = normalized.replace(/;+\s*$/, '').trim();

  if (!/^CREATE\s+TABLE\b/i.test(bodyNoSemi)) {
    errors.push(
      isZh
        ? '语句必须以 CREATE TABLE 开头'
        : 'Statement must start with CREATE TABLE'
    );
    return { valid: false, errors, warnings };
  }

  const headerMatch = bodyNoSemi.match(
    /^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?((?:"[^"]+"|[^\s(]+)(?:\s*\.\s*(?:"[^"]+"|[^\s(]+))?)\s*\(/i
  );
  if (!headerMatch) {
    errors.push(
      isZh
        ? '缺少合法的表名或字段定义左括号 "("，示例：CREATE TABLE ks.tbl (id uuid PRIMARY KEY);'
        : 'Missing valid table name or "(" column list. Example: CREATE TABLE ks.tbl (id uuid PRIMARY KEY);'
    );
    return { valid: false, errors, warnings };
  }

  const fullTableName = headerMatch[1].replace(/\s*\.\s*/g, '.');
  const nameParts = fullTableName.split('.');
  for (const part of nameParts) {
    if (!isValidIdentToken(part)) {
      errors.push(
        isZh
          ? `表名/库名标识符「${part}」不合法（需以字母开头，或使用双引号包裹）`
          : `Invalid identifier "${part}" (must start with a letter or be double-quoted)`
      );
    }
  }

  const openIdx = bodyNoSemi.indexOf('(');
  const closeIdx = findMatchingParen(bodyNoSemi, openIdx);
  if (closeIdx === -1) {
    if (parenDepth === 0) {
      errors.push(isZh ? '字段定义列表缺少闭合括号 ")"' : 'Column definition list is missing ")"');
    }
    return { valid: false, errors, warnings };
  }

  const colsRaw = bodyNoSemi.slice(openIdx + 1, closeIdx).trim();
  if (!colsRaw) {
    errors.push(isZh ? '字段定义列表不能为空' : 'Column definition list cannot be empty');
    return { valid: false, errors, warnings };
  }

  const items = splitTopLevelCommas(colsRaw);
  const definedCols = new Map<string, { displayName: string; isCounter: boolean }>();
  let pkClause: string | null = null;
  let inlinePkCol: string | null = null;

  for (const item of items) {
    const clean = item.replace(/\s+/g, ' ').trim();
    if (/^PRIMARY\s+KEY\b/i.test(clean)) {
      if (pkClause || inlinePkCol) {
        errors.push(isZh ? '存在重复的 PRIMARY KEY 定义' : 'Duplicate PRIMARY KEY definition');
      }
      const pkMatch = clean.match(/^PRIMARY\s+KEY\s*\(([\s\S]*)\)$/i);
      if (!pkMatch || !pkMatch[1].trim()) {
        errors.push(
          isZh
            ? 'PRIMARY KEY 语法错误或为空，示例：PRIMARY KEY ((pk1, pk2), ck1)'
            : 'Invalid or empty PRIMARY KEY clause. Example: PRIMARY KEY ((pk1, pk2), ck1)'
        );
      } else {
        pkClause = pkMatch[1].trim();
      }
      continue;
    }

    const colMatch = clean.match(/^("[^"]+"|\S+)\s+([\s\S]+)$/);
    if (!colMatch) {
      errors.push(
        isZh ? `字段定义「${clean}」缺少数据类型` : `Column definition "${clean}" is missing a data type`
      );
      continue;
    }

    const rawColName = colMatch[1];
    if (!isValidIdentToken(rawColName)) {
      errors.push(
        isZh ? `字段名「${rawColName}」不合法` : `Invalid column name "${rawColName}"`
      );
    }
    const displayCol = normalizeIdent(rawColName);
    const colKey = displayCol.toLowerCase();

    if (definedCols.has(colKey)) {
      errors.push(
        isZh ? `字段名「${displayCol}」重复定义` : `Duplicate column name "${displayCol}"`
      );
    }

    let typePart = colMatch[2].trim();
    if (/\bPRIMARY\s+KEY\b/i.test(typePart)) {
      if (pkClause || inlinePkCol) {
        errors.push(isZh ? '存在重复的 PRIMARY KEY 定义' : 'Duplicate PRIMARY KEY definition');
      }
      inlinePkCol = colKey;
      typePart = typePart.replace(/\bPRIMARY\s+KEY\b/gi, '').trim();
    }
    typePart = typePart.replace(/\bSTATIC\b/gi, '').trim();

    const typeCheck = inspectCqlType(typePart);
    if (typeCheck.kind === 'error') {
      errors.push(
        isZh
          ? `字段「${displayCol}」类型错误：${typeCheck.reason}`
          : `Column "${displayCol}" type error: ${typeCheck.reason}`
      );
    } else if (typeCheck.kind === 'udt') {
      warnings.push(
        isZh
          ? `字段「${displayCol}」使用了非常规类型「${typePart}」（若非自定义 UDT 类型请检查拼写）`
          : `Column "${displayCol}" uses non-built-in type "${typePart}" (verify if it is a UDT)`
      );
    }

    definedCols.set(colKey, { displayName: displayCol, isCounter: typeCheck.isCounter });
  }

  // Parse PRIMARY KEY columns
  const partitionKeys: string[] = [];
  const clusteringKeys: string[] = [];
  const allPkKeys = new Set<string>();

  if (inlinePkCol) {
    partitionKeys.push(inlinePkCol);
    allPkKeys.add(inlinePkCol);
  } else if (pkClause) {
    const pkParts = splitTopLevelCommas(pkClause);
    const firstPart = pkParts[0]?.trim() || '';
    if (firstPart.startsWith('(') && firstPart.endsWith(')')) {
      const innerComposite = firstPart.slice(1, -1).trim();
      if (!innerComposite) {
        errors.push(
          isZh ? '复合分区键不能为空 ()' : 'Composite partition key cannot be empty ()'
        );
      } else {
        for (const p of splitTopLevelCommas(innerComposite)) {
          const k = normalizeIdent(p).toLowerCase();
          partitionKeys.push(k);
          allPkKeys.add(k);
        }
      }
    } else if (firstPart) {
      const k = normalizeIdent(firstPart).toLowerCase();
      partitionKeys.push(k);
      allPkKeys.add(k);
    }

    for (let i = 1; i < pkParts.length; i += 1) {
      const k = normalizeIdent(pkParts[i]).toLowerCase();
      clusteringKeys.push(k);
      allPkKeys.add(k);
    }

    for (const k of allPkKeys) {
      if (!definedCols.has(k)) {
        errors.push(
          isZh
            ? `PRIMARY KEY 中引用的列「${k}」未在字段列表中定义`
            : `PRIMARY KEY references undefined column "${k}"`
        );
      }
    }
  } else {
    errors.push(
      isZh
        ? '缺少 PRIMARY KEY 定义（Cassandra 每张表必须定义主键）'
        : 'Missing PRIMARY KEY definition (required in Cassandra)'
    );
  }

  // Cassandra counter table rules
  const counterCols = Array.from(definedCols.entries()).filter(([, info]) => info.isCounter);
  if (counterCols.length > 0) {
    for (const [k, info] of counterCols) {
      if (allPkKeys.has(k)) {
        errors.push(
          isZh
            ? `counter 列「${info.displayName}」不能作为主键（PK/CK）`
            : `Counter column "${info.displayName}" cannot be part of PRIMARY KEY`
        );
      }
    }
    const nonCounterRegularCols = Array.from(definedCols.entries()).filter(
      ([k, info]) => !info.isCounter && !allPkKeys.has(k)
    );
    if (nonCounterRegularCols.length > 0) {
      errors.push(
        isZh
          ? `Cassandra 不允许 counter 表混用普通非 counter 列（${nonCounterRegularCols.map(([, c]) => c.displayName).join(', ')}）`
          : `Counter tables cannot mix non-counter regular columns (${nonCounterRegularCols.map(([, c]) => c.displayName).join(', ')})`
      );
    }
  }

  // Check trailing WITH clause
  const trailing = bodyNoSemi.slice(closeIdx + 1).trim();
  if (trailing) {
    if (!/^WITH\b/i.test(trailing)) {
      errors.push(
        isZh
          ? `表定义后的选项语法错误：「${trailing.slice(0, 40)}」，应以 WITH 开头`
          : `Unexpected trailing clause "${trailing.slice(0, 40)}"; table options must start with WITH`
      );
    } else {
      const withBody = trailing.replace(/^WITH\b/i, '').trim();
      if (!withBody) {
        errors.push(
          isZh ? 'WITH 关键字后缺少表属性选项' : 'WITH keyword must be followed by table options'
        );
      } else {
        const orderMatch = withBody.match(/CLUSTERING\s+ORDER\s+BY\s*\(([\s\S]*?)\)/i);
        if (orderMatch) {
          const orderItems = splitTopLevelCommas(orderMatch[1]);
          for (const oi of orderItems) {
            const m = oi.trim().match(/^("[^"]+"|\S+)\s+(ASC|DESC)$/i);
            if (!m) {
              errors.push(
                isZh
                  ? `CLUSTERING ORDER BY 语法错误：「${oi}」，格式应为 col ASC/DESC`
                  : `Invalid CLUSTERING ORDER BY item "${oi}"; expected "col ASC|DESC"`
              );
              continue;
            }
            const colKey = normalizeIdent(m[1]).toLowerCase();
            if (!clusteringKeys.includes(colKey)) {
              errors.push(
                isZh
                  ? `CLUSTERING ORDER BY 中的列「${normalizeIdent(m[1])}」必须是聚簇键 (CK)`
                  : `CLUSTERING ORDER BY column "${normalizeIdent(m[1])}" must be a clustering key`
              );
            }
          }
        }
      }
    }
  }

  if (!hasSemi && errors.length === 0) {
    warnings.push(
      isZh ? '建议在语句末尾添加分号 ";"' : 'Consider ending the statement with a semicolon ";"'
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Return theme-aware Tailwind badge classes for a Cassandra CQL data type.
 */
export function getCqlTypeBadgeClass(typeName: string): string {
  const base = typeName.trim().toLowerCase().split('<')[0].trim();
  if (base === 'text' || base === 'varchar' || base === 'ascii') {
    return 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300';
  }
  if (
    base === 'int' ||
    base === 'bigint' ||
    base === 'smallint' ||
    base === 'tinyint' ||
    base === 'varint' ||
    base === 'float' ||
    base === 'double' ||
    base === 'decimal'
  ) {
    return 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300';
  }
  if (base === 'counter') {
    return 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300';
  }
  if (
    base === 'timestamp' ||
    base === 'date' ||
    base === 'time' ||
    base === 'duration'
  ) {
    return 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300';
  }
  if (base === 'uuid' || base === 'timeuuid') {
    return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
  }
  if (base === 'boolean') {
    return 'border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-300';
  }
  if (
    base === 'list' ||
    base === 'set' ||
    base === 'map' ||
    base === 'tuple' ||
    base === 'frozen' ||
    base === 'vector'
  ) {
    return 'border-fuchsia-500/30 bg-fuchsia-500/10 text-fuchsia-700 dark:text-fuchsia-300';
  }
  if (base === 'blob' || base === 'inet') {
    return 'border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300';
  }
  return 'border-slate-500/30 bg-slate-500/10 text-slate-700 dark:text-slate-300';
}
