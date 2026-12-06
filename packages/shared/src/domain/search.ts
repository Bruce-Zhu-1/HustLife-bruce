/**
 * 零外部 API Key 检索引擎：
 * 1. Levenshtein 拼写容错模糊检索（借鉴 TUM NavigaTUM）
 * 2. BM25 + 华中大校园同义词扩展语义检索（借鉴 Cornell Resell）
 */

export function levenshteinDistance(a: string, b: string): number {
  const s = a.toLowerCase();
  const t = b.toLowerCase();
  const m = s.length;
  const n = t.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

export function fuzzyScore(query: string, candidates: string[]): number {
  const q = query.trim().toLowerCase();
  if (!q) return 1;
  let best = 0;

  for (const raw of candidates) {
    const text = raw.toLowerCase();
    if (!text) continue;
    if (text === q) return 100;
    if (text.startsWith(q)) {
      best = Math.max(best, 90);
      continue;
    }
    if (text.includes(q)) {
      best = Math.max(best, 78);
      continue;
    }
    // 字符子序列匹配
    let qi = 0;
    for (let ti = 0; ti < text.length && qi < q.length; ti++) {
      if (text[ti] === q[qi]) qi++;
    }
    if (qi === q.length) {
      best = Math.max(best, 65);
      continue;
    }
    // 拼写容错编辑距离
    const dist = levenshteinDistance(q, text.slice(0, Math.max(text.length, q.length)));
    const maxLen = Math.max(q.length, text.length);
    const ratio = 1 - dist / maxLen;
    if (ratio >= 0.45) {
      best = Math.max(best, Math.round(ratio * 60));
    }
  }
  return best;
}

const CAMPUS_SYNONYMS: string[][] = [
  ['高数', '高等数学', '微积分', '同济', '数学分析', 'calculus'],
  ['线代', '线性代数', '矩阵'],
  ['大物', '大学物理', '物理实验'],
  ['计网', '计算机网络', '谢希仁', '自顶向下'],
  ['操作系统', 'os', 'ostep', '汤小丹'],
  ['数据结构', '算法', '严蔚敏', 'leetcode'],
  ['教材', '课本', '书', '书籍', '参考书', '习题集', '笔记', '资料'],
  ['自行车', '单车', '山地车', '公路车', '捷安特', '美利达', '代步', '电动车'],
  ['电脑', '笔记本', 'macbook', 'thinkpad', '显卡', '显示器', '键盘', '机械键盘', '鼠标', '平板', 'ipad'],
  ['耳机', 'airpods', '降噪', '音响', '蓝牙'],
  ['考研', '408', '肖秀荣', '王道', '真题', '英语一'],
  ['校园卡', '一卡通', '饭卡', '学生证', '证件'],
  ['雨伞', '遮阳伞', '伞'],
  ['羽毛球', '篮球', '网球', '乒乓球', '球拍', '哑铃', '健身'],
  ['百景园', '韵苑', '东一', '东三', '西一', '集锦园', '食堂', '干饭', '美食'],
  ['绝望坡', '东九', '西十二', '醉晚亭', '南大门', '图书馆'],
];

function tokenize(text: string): string[] {
  const lower = text.toLowerCase();
  const tokens = new Set<string>();
  // 英文/数字词元
  for (const m of lower.match(/[a-z0-9]+/g) ?? []) {
    tokens.add(m);
  }
  // 中文 1-gram & 2-gram + 词典词命中
  const zhChunks = lower.match(/[\u4e00-\u9fa5]+/g) ?? [];
  for (const chunk of zhChunks) {
    tokens.add(chunk);
    for (let i = 0; i < chunk.length; i++) {
      tokens.add(chunk[i]);
      if (i + 1 < chunk.length) tokens.add(chunk.slice(i, i + 2));
      if (i + 2 < chunk.length) tokens.add(chunk.slice(i, i + 3));
    }
  }
  return Array.from(tokens);
}

function expandWithSynonyms(query: string): { direct: string[]; expanded: string[] } {
  const direct = tokenize(query);
  const expanded = new Set<string>();
  const qLower = query.toLowerCase();

  for (const group of CAMPUS_SYNONYMS) {
    const hit = group.some((word) => qLower.includes(word.toLowerCase()) || direct.includes(word.toLowerCase()));
    if (hit) {
      for (const w of group) {
        for (const t of tokenize(w)) expanded.add(t);
      }
    }
  }
  return { direct, expanded: Array.from(expanded) };
}

export interface SearchableDoc<T> {
  item: T;
  title: string;
  body: string;
  tags?: string[];
}

export function semanticSearch<T>(docs: SearchableDoc<T>[], query: string): Array<{ item: T; score: number; matchedBy: string[] }> {
  const q = query.trim();
  if (!q) {
    return docs.map((d) => ({ item: d.item, score: 1, matchedBy: [] }));
  }
  const { direct, expanded } = expandWithSynonyms(q);
  const N = Math.max(1, docs.length);
  const docTokens = docs.map((d) => ({
    titleTokens: new Set(tokenize(d.title)),
    bodyTokens: new Set(tokenize(`${d.body} ${(d.tags ?? []).join(' ')}`)),
    rawTitle: d.title.toLowerCase(),
    rawAll: `${d.title} ${d.body} ${(d.tags ?? []).join(' ')}`.toLowerCase(),
  }));

  // 统计 DF 用于近似 IDF
  const df = new Map<string, number>();
  for (const dt of docTokens) {
    const union = new Set([...dt.titleTokens, ...dt.bodyTokens]);
    for (const tok of union) {
      df.set(tok, (df.get(tok) ?? 0) + 1);
    }
  }

  const results: Array<{ item: T; score: number; matchedBy: string[] }> = [];
  const qLower = q.toLowerCase();

  for (let i = 0; i < docs.length; i++) {
    const dt = docTokens[i];
    let score = 0;
    const matchedBy = new Set<string>();

    if (dt.rawTitle.includes(qLower)) {
      score += 18;
      matchedBy.add('标题精准匹配');
    } else if (dt.rawAll.includes(qLower)) {
      score += 10;
      matchedBy.add('正文匹配');
    }

    for (const tok of direct) {
      const idf = Math.log(1 + (N - (df.get(tok) ?? 0) + 0.5) / ((df.get(tok) ?? 0) + 0.5));
      if (dt.titleTokens.has(tok)) {
        score += 4.2 * idf;
        matchedBy.add(tok);
      } else if (dt.bodyTokens.has(tok)) {
        score += 2.0 * idf;
        matchedBy.add(tok);
      }
    }

    for (const tok of expanded) {
      if (direct.includes(tok)) continue;
      if (dt.titleTokens.has(tok)) {
        score += 1.6;
        matchedBy.add('语义关联');
      } else if (dt.bodyTokens.has(tok)) {
        score += 0.8;
        matchedBy.add('语义关联');
      }
    }

    if (score > 0.5) {
      results.push({ item: docs[i].item, score: Number(score.toFixed(2)), matchedBy: Array.from(matchedBy).slice(0, 4) });
    }
  }

  return results.sort((a, b) => b.score - a.score);
}
