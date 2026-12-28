// F004: CSV 行解析 parseCsvLine（RFC 4180 严格子集 · 单行）
// 契约基准：docs/features/F004-csv-parse.md 钉定向量表（接受 21 + 拒绝 14）
export function parseCsvLine(line) {
  if (typeof line !== 'string') {
    throw new TypeError(`parseCsvLine: line must be a string, received ${String(line)}`);
  }
  // D4 单行契约：\n / \r 任何位置 RangeError（调用方负责剥离行终止符）
  if (line.includes('\n') || line.includes('\r')) {
    throw new RangeError('parseCsvLine: line must be a single line (no \\n or \\r)');
  }
  const fields = [];
  const n = line.length;
  let i = 0;
  while (true) {
    if (i < n && line[i] === '"') {
      // 引号字段："" 转义为字面 "，单个 " 闭合；闭合后仅允许 , 或行尾
      i += 1;
      let field = '';
      let closed = false;
      while (i < n) {
        if (line[i] === '"') {
          if (line[i + 1] === '"') {
            field += '"';
            i += 2;
          } else {
            closed = true;
            i += 1;
            break;
          }
        } else {
          field += line[i];
          i += 1;
        }
      }
      if (!closed) {
        throw new RangeError('parseCsvLine: unclosed quoted field');
      }
      if (i < n && line[i] !== ',') {
        throw new RangeError('parseCsvLine: unexpected character after closing quote');
      }
      fields.push(field);
    } else {
      // 未引号字段：原样保留（含空格，D1 无 trim）；遇 " 拒绝（D2）
      let field = '';
      while (i < n && line[i] !== ',') {
        if (line[i] === '"') {
          throw new RangeError('parseCsvLine: quote not at field start');
        }
        field += line[i];
        i += 1;
      }
      fields.push(field);
    }
    if (i >= n) break;
    i += 1; // 消费 ,
    if (i === n) {
      fields.push(''); // 尾逗号 → 末字段为空（D5 空字段保留）
      break;
    }
  }
  return fields;
}
