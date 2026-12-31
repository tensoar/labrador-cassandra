import type { KeyspaceInfo } from '../../shared/types';

interface CompletionOption {
  label: string;
  type?: string;
  detail?: string;
  info?: string;
  boost?: number;
  apply?: string;
}

interface CompletionContextLike {
  pos: number;
  explicit: boolean;
  state: {
    doc: {
      toString: () => string;
    };
  };
  matchBefore: (re: RegExp) => { from: number; to: number; text: string } | null;
}

function unquote(ident: string): string {
  const trimmed = ident.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    return trimmed.slice(1, -1).replace(/""/g, '"');
  }
  return trimmed;
}

/**
 * Extract the statement around `pos` delimited by semicolons.
 */
function getStatementAroundCursor(fullText: string, pos: number): {
  stmt: string;
  localPos: number;
} {
  let start = 0;
  let end = fullText.length;
  for (let i = pos - 1; i >= 0; i -= 1) {
    if (fullText[i] === ';') {
      start = i + 1;
      break;
    }
  }
  for (let i = pos; i < fullText.length; i += 1) {
    if (fullText[i] === ';') {
      end = i;
      break;
    }
  }
  return { stmt: fullText.slice(start, end), localPos: pos - start };
}

interface ReferencedTable {
  keyspace?: string;
  table: string;
}

/**
 * Find table references in the current CQL statement (FROM, UPDATE, INSERT INTO, DELETE FROM, etc.).
 */
function extractReferencedTables(stmt: string): ReferencedTable[] {
  const refs: ReferencedTable[] = [];
  const seen = new Set<string>();
  const identPart = '(?:"[^"]+"|[a-zA-Z_][a-zA-Z0-9_]*)';
  const pattern = new RegExp(
    `\\b(?:FROM|UPDATE|INTO|TABLE|TRUNCATE)\\s+(${identPart})(?:\\s*\\.\\s*(${identPart}))?`,
    'gi'
  );
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(stmt)) !== null) {
    const first = unquote(m[1]);
    const second = m[2] ? unquote(m[2]) : undefined;
    const ref: ReferencedTable = second
      ? { keyspace: first, table: second }
      : { table: first };
    const key = `${ref.keyspace || ''}.${ref.table}`.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      refs.push(ref);
    }
  }
  return refs;
}

/**
 * Create a CodeMirror 6 autocomplete source for Cassandra CQL that prioritizes
 * columns from the table(s) referenced in the current statement (e.g. inside WHERE/SET/SELECT/ORDER BY).
 */
export function createCqlSchemaCompletion(keyspaces: KeyspaceInfo[]) {
  const ksLookup = new Map<string, KeyspaceInfo>();
  for (const ks of keyspaces) {
    ksLookup.set(ks.name.toLowerCase(), ks);
  }

  return (context: CompletionContextLike) => {
    const fullText = context.state.doc.toString();
    const { stmt, localPos } = getStatementAroundCursor(fullText, context.pos);
    const beforeCursor = stmt.slice(0, localPos);

    // 1. After "identifier." -> suggest tables of that keyspace (or columns of that table)
    const dotMatch = context.matchBefore(/(?:"[^"]+"|[a-zA-Z_][a-zA-Z0-9_]*)\.[a-zA-Z0-9_"]*$/);
    if (dotMatch) {
      const dotIdx = dotMatch.text.indexOf('.');
      const prefix = unquote(dotMatch.text.slice(0, dotIdx)).toLowerCase();
      const from = dotMatch.from + dotIdx + 1;

      const ks = ksLookup.get(prefix);
      if (ks) {
        return {
          from,
          options: ks.tables.map<CompletionOption>((tbl) => ({
            label: tbl.name,
            type: 'class',
            detail: `${tbl.columns.length} cols`,
            boost: 95,
          })),
          validFor: /^[a-zA-Z0-9_"]*$/,
        };
      }

      // Otherwise check if prefix matches a referenced table name
      for (const k of keyspaces) {
        const tbl = k.tables.find((t) => t.name.toLowerCase() === prefix);
        if (tbl) {
          return {
            from,
            options: tbl.columns.map<CompletionOption>((col) => ({
              label: col.name,
              type: 'property',
              detail: `${col.typeName}${col.isPartitionKey ? ' · PK' : col.isClusteringKey ? ' · CK' : ''}`,
              boost: 99,
            })),
            validFor: /^[a-zA-Z0-9_"]*$/,
          };
        }
      }
      return null;
    }

    const word = context.matchBefore(/[a-zA-Z_][a-zA-Z0-9_]*/);
    const textWithoutCurrentWord = word
      ? beforeCursor.slice(0, beforeCursor.length - word.text.length)
      : beforeCursor;

    // 2. Right after FROM / UPDATE / INTO / TRUNCATE -> suggest keyspace.table & keyspaces
    if (/\b(?:FROM|UPDATE|INTO|TRUNCATE)\s+$/i.test(textWithoutCurrentWord)) {
      const options: CompletionOption[] = [];
      for (const ks of keyspaces) {
        options.push({
          label: ks.name,
          type: 'namespace',
          detail: `${ks.tables.length} tables`,
          boost: 88,
        });
        for (const tbl of ks.tables) {
          options.push({
            label: `${ks.name}.${tbl.name}`,
            type: 'class',
            detail: `${tbl.columns.length} cols`,
            boost: 92,
          });
        }
      }
      return {
        from: word ? word.from : context.pos,
        options,
        validFor: /^[a-zA-Z0-9_.]*$/,
      };
    }

    // 3. Inside column context (WHERE, AND, OR, SET, SELECT, ORDER BY, GROUP BY)
    const refs = extractReferencedTables(stmt);
    const isColumnContext =
      /\b(?:WHERE|AND|OR|SET|ORDER\s+BY|GROUP\s+BY)\b[\s\S]*$/i.test(beforeCursor) ||
      /\bSELECT\s+(?:DISTINCT\s+)?(?:[\s\S]*,\s*)?$/i.test(textWithoutCurrentWord);

    if (refs.length > 0 && isColumnContext) {
      if (!word && !context.explicit) {
        // Trigger right after space following WHERE / AND / OR / SET / comma
        if (!/(?:\b(?:WHERE|AND|OR|SET|BY)|,)\s+$/i.test(beforeCursor)) {
          return null;
        }
      }

      const options: CompletionOption[] = [];
      const seenCols = new Set<string>();

      for (const ref of refs) {
        const candidateKeyspaces = ref.keyspace
          ? [ksLookup.get(ref.keyspace.toLowerCase())].filter(
              (k): k is KeyspaceInfo => Boolean(k)
            )
          : keyspaces;

        for (const ks of candidateKeyspaces) {
          const tbl = ks.tables.find(
            (t) => t.name.toLowerCase() === ref.table.toLowerCase()
          );
          if (!tbl) continue;

          for (const col of tbl.columns) {
            const key = col.name.toLowerCase();
            if (seenCols.has(key)) continue;
            seenCols.add(key);
            const roleTag = col.isPartitionKey
              ? ' · PK'
              : col.isClusteringKey
              ? ' · CK'
              : '';
            options.push({
              label: col.name,
              type: 'property',
              detail: `${col.typeName}${roleTag}`,
              info: `${ks.name}.${tbl.name}.${col.name} (${col.typeName}${roleTag})`,
              boost: col.isPartitionKey ? 100 : col.isClusteringKey ? 98 : 96,
            });
          }
        }
      }

      if (options.length > 0) {
        return {
          from: word ? word.from : context.pos,
          options,
          validFor: /^[a-zA-Z0-9_]*$/,
        };
      }
    }

    return null;
  };
}
