#!/usr/bin/env node
/**
 * 心镜 · XinJing Engine —— CSS 结构自检（零依赖，Node.js ≥ 18）
 *
 * 去掉注释与字符串后检查 { } 与 ( ) 是否成对、是否存在提前闭合，
 * 用于 CI 快速发现手改样式时漏写 / 多写的括号。
 *
 * 用法：node scripts/check-css.mjs [file ...]   （默认检查 frontend/style.css）
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = process.argv.slice(2).length ? process.argv.slice(2) : [path.join(ROOT, 'frontend', 'style.css')];

function check(file) {
  const src = readFileSync(file, 'utf8');
  const stack = [];
  const problems = [];
  let line = 1;
  let rules = 0;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (ch === '\n') { line += 1; continue; }
    if (ch === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      if (end < 0) { problems.push(`第 ${line} 行：注释未闭合`); break; }
      line += (src.slice(i, end).match(/\n/g) || []).length;
      i = end + 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < src.length && src[j] !== ch) {
        if (src[j] === '\\') j += 1;
        else if (src[j] === '\n') { problems.push(`第 ${line} 行：字符串未闭合`); break; }
        j += 1;
      }
      i = j;
      continue;
    }
    if (ch === '{' || ch === '(') {
      stack.push({ ch, line });
      if (ch === '{') rules += 1;
    } else if (ch === '}' || ch === ')') {
      const want = ch === '}' ? '{' : '(';
      const top = stack.pop();
      if (!top) problems.push(`第 ${line} 行：多余的「${ch}」`);
      else if (top.ch !== want) problems.push(`第 ${line} 行：「${ch}」与第 ${top.line} 行的「${top.ch}」不匹配`);
    }
  }
  stack.forEach((s) => problems.push(`第 ${s.line} 行：「${s.ch}」未闭合`));
  return { problems, rules, lines: line };
}

let failed = false;
for (const f of files) {
  const rel = path.relative(ROOT, path.resolve(f)) || f;
  const { problems, rules, lines } = check(f);
  if (problems.length) {
    failed = true;
    console.error(`✗ ${rel}：发现 ${problems.length} 处括号问题`);
    problems.slice(0, 20).forEach((p) => console.error(`  - ${p}`));
  } else {
    console.log(`✓ ${rel}：${lines} 行 · ${rules} 个块，括号全部成对`);
  }
}
process.exit(failed ? 1 : 0);
