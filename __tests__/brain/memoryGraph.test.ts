import { describe, expect, it } from 'vitest';
import {
  buildAdjacency, caseFacts, checkBranches, checkTree, conditionTest, decisionTree, findInTree, fold, matchScore, pathNode, recall, shortestPath, similarMemories, terms, titleSimilarity, trace, treeRoots, walkTree,
  type MemLink, type MemNode, type SearchableTree,
} from '@/features/brain/lib/memoryGraph';

const node = (id: string, title: string, extra: Partial<MemNode> = {}): MemNode =>
  ({ id, title, kind: 'note', tags: [], projectId: 'p1', pinned: false, content: '', ...extra });
const link = (from: string, to: string, relation: MemLink['relation'], condition: string | null = null): MemLink => ({ from, to, relation, condition });

describe('fold and terms', () => {
  it('drops Vietnamese marks and filler words', () => {
    expect(fold('Đặt tên DẦM')).toBe('dat ten dam');
    expect(terms('Đặt tên dầm thế nào?')).toEqual(['dat', 'ten', 'dam']);
  });
});

describe('trace', () => {
  // span → beam size → deflection check; the beam size decision is a branch of "which section?".
  const links = [
    link('span', 'size', 'causes'),
    link('size', 'deflection', 'causes'),
    link('which', 'size', 'branch', 'nhịp > 9 m'),
    link('v2', 'size', 'supersedes'),
    link('v3', 'v2', 'supersedes'),
  ];
  it('walks back for why, forward for what it led to, and to the newest replacement', () => {
    const t = trace('size', links);
    expect(t.why.map(s => [s.id, s.via, s.condition])).toEqual([['span', 'causes', null], ['which', 'branch', 'nhịp > 9 m']]);
    expect(t.leadsTo.map(s => s.id)).toEqual(['deflection']);
    expect(t.current).toBe('v3');
  });
  it('survives cycles', () => {
    const t = trace('a', [link('a', 'b', 'causes'), link('b', 'a', 'causes')]);
    expect(t.leadsTo.map(s => s.id)).toEqual(['b']);
    expect(t.why.map(s => s.id)).toEqual(['b']);
  });
});

describe('decisionTree', () => {
  it('builds branches with their conditions and marks cycles', () => {
    const links = [
      link('q', 'big', 'branch', 'nhịp > 9 m'), link('q', 'small', 'branch', 'ngược lại'),
      link('big', 'check', 'branch', 'có tải tập trung'), link('check', 'q', 'branch', 'làm lại'),
      link('q', 'other', 'causes'),
    ];
    const t = decisionTree('q', links);
    expect(t.branches.map(b => [b.condition, b.node.id])).toEqual([['nhịp > 9 m', 'big'], ['ngược lại', 'small']]);
    expect(t.branches[0].node.branches[0].node.branches[0].node).toEqual({ id: 'q', branches: [], cycle: true });
    expect(treeRoots(links)).toEqual([]); // q is itself reached by a branch (the loop)
    expect(treeRoots(links.slice(0, 3))).toEqual(['q']);
  });
});

describe('shortestPath', () => {
  const nodes = [
    node('a', 'A', { tags: ['bim'] }), node('b', 'B'), node('c', 'C', { tags: ['bim'], projectId: null }),
    node('d', 'D', { projectId: 'p2' }), node('e', 'E', { projectId: null }),
  ];
  const adj = buildAdjacency(nodes, [link('a', 'b', 'causes')]);
  it('prefers links, then tags, then projects', () => {
    expect(shortestPath(adj, 'a', 'b')?.map(s => s.id)).toEqual(['a', 'b']);
    expect(shortestPath(adj, 'b', 'c')?.map(s => s.id)).toEqual(['b', 'a', pathNode.tag('bim'), 'c']);
    expect(shortestPath(adj, 'a', 'b')![1].via).toEqual({ type: 'link', relation: 'causes', forward: true, condition: null });
    expect(shortestPath(adj, 'b', 'a')![1].via).toMatchObject({ forward: false });
  });
  it('follows a chain of links rather than the shared project', () => {
    const chain = [node('x1', 'X1'), node('x2', 'X2'), node('x3', 'X3'), node('x4', 'X4')];
    const a2 = buildAdjacency(chain, [link('x1', 'x2', 'causes'), link('x2', 'x3', 'causes'), link('x3', 'x4', 'related')]);
    expect(shortestPath(a2, 'x1', 'x4')?.map(s => s.id)).toEqual(['x1', 'x2', 'x3', 'x4']);
  });
  it('returns null when nothing connects', () => {
    expect(shortestPath(adj, 'a', 'e')).toBeNull();
    expect(shortestPath(adj, 'a', 'a')).toEqual([{ id: 'a', via: null }]);
  });
});

describe('recall', () => {
  const nodes = [
    node('naming', 'Đặt tên dầm D{rộng}x{cao}', { tags: ['revit', 'ket-cau'], content: 'Dầm đặt tên theo mm' }),
    node('why', 'Thống nhất với nhà thầu kết cấu', { content: 'Họp 20/11' }),
    node('units', 'Đơn vị mặc định là mm', { projectId: null, pinned: true, tags: ['revit'] }),
    node('old', 'Đặt tên dầm B-xxx', { content: 'cũ' }),
    node('other', 'Đặt tên dầm ở dự án khác', { projectId: 'p2' }),
    node('noise', 'Màu ống gió'),
  ];
  const links = [link('why', 'naming', 'causes'), link('naming', 'old', 'supersedes')];

  it('ranks matches, brings in their reasons, and sinks replaced ones', () => {
    const r = recall('đặt tên dầm thế nào', nodes, links, { project: 'p1' });
    const ids = r.map(x => x.id);
    expect(ids[0]).toBe('naming');
    expect(ids).toContain('why');
    expect(ids).not.toContain('other'); // another project
    expect(ids).not.toContain('noise');
    const why = r.find(x => x.id === 'why')!;
    expect(why.reason).toBe('linked');
    expect(why.path.map(p => p.id)).toEqual(['naming', 'why']);
    const old = r.find(x => x.id === 'old')!;
    expect(old.supersededBy).toBe('naming');
    expect(ids.indexOf('old')).toBeGreaterThan(ids.indexOf('why'));
  });

  it('reaches shared memories through a tag', () => {
    const r = recall('đặt tên dầm', nodes, links, { project: 'p1' });
    const units = r.find(x => x.id === 'units');
    expect(units?.path.at(-1)?.via).toEqual({ type: 'tag', tag: 'revit' });
  });

  it('finds nothing for an empty question', () => {
    expect(recall('và là của', nodes, links)).toEqual([]);
    expect(matchScore(nodes[0], [])).toBe(0);
  });
});

describe('searching a decision tree', () => {
  const leaf = (id: string, title = id, excerpt = ''): SearchableTree => ({ memory: { id, title, excerpt }, branches: [] });
  const tree: SearchableTree = {
    memory: { id: 'root', title: 'Chọn tiết diện dầm theo nhịp' },
    branches: [
      { condition: 'nhịp > 9 m', node: { memory: { id: 'long', title: 'D300x800' }, branches: [
        { condition: 'có tải tập trung lớn', node: leaf('stiff', 'Kiểm tra võng L/400') },
        { condition: 'ngược lại', node: leaf('plain-long', 'Giữ nguyên') },
      ] } },
      { condition: '6 m < nhịp ≤ 9 m', node: { memory: { id: 'mid', title: 'D250x600' }, branches: [
        { condition: 'có dầm phụ gác lên', node: leaf('stirrups', 'Thêm thép đai dày', 'Đai Φ8a100') },
        { condition: 'không có dầm phụ', node: leaf('typical', 'Bản vẽ điển hình') },
      ] } },
      { condition: 'nhịp ≤ 6 m', node: leaf('small', 'D200x400') },
    ],
  };
  const ids = (q: string) => {
    const r = walkTree(tree, q);
    let at = tree;
    return [...r.steps.map(s => (at = at.branches[s.branch].node).memory.id), r.done ? 'done' : `?${r.options.join('|')}`];
  };

  it('reads numbers and checks them against the conditions', () => {
    expect(caseFacts('Nhịp 9,6 m; cao = 3.6')).toEqual(new Map([['nhip', 9.6], ['cao', 3.6]]));
    expect(conditionTest('6 m < nhịp ≤ 9 m')!.ok(9)).toBe(true);
    expect(conditionTest('6 m < nhịp ≤ 9 m')!.ok(6)).toBe(false);
    expect(conditionTest('nhịp >= 9')!.ok(9)).toBe(true);
    expect(conditionTest('có tải tập trung')).toBeNull();
  });

  it('walks to a conclusion from the case', () => {
    expect(ids('nhịp 9.6 m, có tải tập trung lớn')).toEqual(['long', 'stiff', 'done']);
    expect(ids('nhịp 8 m có dầm phụ gác lên')).toEqual(['mid', 'stirrups', 'done']);
    expect(ids('nhịp 8 m, không có dầm phụ')).toEqual(['mid', 'typical', 'done']);
    expect(ids('nhịp 5 m')).toEqual(['small', 'done']);
    expect(walkTree(tree, 'nhịp 5 m').steps[0].by).toBe('number');
  });

  it('takes the fallback branch only when the case speaks to the choice, else stops with the options', () => {
    expect(ids('nhịp 12 m, tải phân bố đều')).toEqual(['long', 'plain-long', 'done']);
    expect(ids('nhịp 12 m')).toEqual(['long', '?có tải tập trung lớn|ngược lại']);
    expect(ids('dầm gì')).toEqual(['?nhịp > 9 m|6 m < nhịp ≤ 9 m|nhịp ≤ 6 m']);
  });

  it('finds nodes by words, with their path', () => {
    const f = findInTree(tree, 'thép đai');
    expect(f[0]).toMatchObject({ id: 'stirrups', path: [1, 0] });
    expect(f).toHaveLength(1); // "Bản vẽ điển hình" and others match neither word strongly
    expect(findInTree(tree, 'và là')).toEqual([]);
  });
});

describe('near duplicates', () => {
  it('scores titles by the words they share', () => {
    expect(titleSimilarity('Quy ước đặt tên dầm', 'Đặt tên dầm D{rộng}x{cao}')).toBeCloseTo(0.6); // 2·3 / (5 + 5)
    expect(titleSimilarity('Quy ước đặt tên dầm', 'Quy ước commit')).toBeCloseTo(0.5); // two generic words: below 0.6
    expect(titleSimilarity('Đặt tên dầm', 'Đặt tên dầm D{rộng}x{cao}')).toBeCloseTo(0.75);
    expect(titleSimilarity('Màu ống gió', 'Đặt tên dầm')).toBe(0);
    expect(titleSimilarity('Stack', 'stack')).toBe(1);
    expect(titleSimilarity('Stack', 'Stack của dự án mới')).toBe(0);
  });
  it('picks the alike ones, most alike first', () => {
    const c = [{ id: '1', title: 'Đặt tên dầm D{rộng}x{cao}' }, { id: '2', title: 'Màu hệ thống MEP' }, { id: '3', title: 'Quy ước đặt tên cột' }];
    // Words only: "đặt tên cột" shares more words than "đặt tên dầm D…", so both are shown as possible duplicates.
    expect(similarMemories('Quy ước đặt tên dầm', c).map(x => x.item.id)).toEqual(['3', '1']);
    expect(similarMemories('Quy ước đặt tên dầm', c, { exclude: '3' }).map(x => x.item.id)).toEqual(['1']);
    expect(similarMemories('Màu ống gió', c)).toEqual([]);
  });
});

describe('checking a tree', () => {
  const kinds = (cs: (string | null)[]) => checkBranches(cs).map(i => i.kind);
  const messages = (cs: (string | null)[]) => checkBranches(cs).map(i => i.message);

  it('passes conditions that cover every case once', () => {
    expect(checkBranches(['nhịp ≤ 6 m', '6 m < nhịp ≤ 9 m', 'nhịp > 9 m'])).toEqual([]);
    expect(checkBranches(['có dầm phụ gác lên', 'không có dầm phụ'])).toEqual([]);
    expect(checkBranches(['nhịp > 9 m', 'ngược lại'])).toEqual([]);
    expect(checkBranches(['nhịp > 9 m'])).toEqual([]);
  });

  it('finds the values two branches share', () => {
    expect(messages(['nhịp ≤ 9 m', 'nhịp ≥ 9 m'])).toEqual(['“nhịp ≤ 9 m” và “nhịp ≥ 9 m” cùng đúng khi nhịp = 9 m.']);
    expect(messages(['nhịp ≤ 8 m', '6 m < nhịp ≤ 9 m', 'nhịp > 9 m'])).toEqual(['“nhịp ≤ 8 m” và “6 m < nhịp ≤ 9 m” cùng đúng khi 6 m < nhịp ≤ 8 m.']);
    expect(kinds(['nhịp < 9 m', 'nhịp ≥ 9 m'])).toEqual([]);
  });

  it('finds the values no branch takes', () => {
    expect(messages(['6 m < nhịp ≤ 9 m', 'nhịp > 9 m'])).toEqual(['Chưa có nhánh cho nhịp ≤ 6 m.']);
    expect(messages(['nhịp < 6 m', 'nhịp > 6 m'])).toEqual(['Chưa có nhánh cho nhịp = 6 m.']);
    expect(messages(['nhịp ≤ 6 m', 'nhịp > 9 m'])).toEqual(['Chưa có nhánh cho 6 m < nhịp ≤ 9 m.']);
    expect(messages(['nhịp ≤ 6 m', '6 m < nhịp ≤ 9 m'])).toEqual(['Chưa có nhánh cho nhịp > 9 m.']);
    expect(kinds(['6 m < nhịp ≤ 9 m', 'trường hợp khác'])).toEqual([]);
  });

  it('flags the same condition twice, a missing condition and mixed quantities', () => {
    expect(kinds(['nhịp > 9 m', 'Nhịp > 9 m', 'nhịp ≤ 9 m'])).toEqual(['duplicate']);
    expect(kinds(['nhịp > 9 m', null])).toEqual(['unconditioned']);
    expect(messages(['nhịp > 9 m', 'tải > 50 kN'])[0]).toContain('nhiều đại lượng (nhịp, tải)');
  });

  it('walks the whole tree, with where each issue is and loops', () => {
    const leaf = (id: string) => ({ memory: { id, title: id.toUpperCase() }, branches: [] });
    const tree = {
      memory: { id: 'q', title: 'Q' },
      branches: [
        { condition: 'nhịp > 9 m', node: { memory: { id: 'a', title: 'A' }, branches: [{ condition: 'x', node: leaf('c') }, { condition: 'x', node: leaf('d') }] } },
        { condition: 'nhịp ≤ 9 m', node: { memory: { id: 'b', title: 'B' }, branches: [{ condition: 'lại', node: { memory: { id: 'q', title: 'Q' }, branches: [], cycle: true } }] } },
      ],
    };
    expect(checkTree(tree).map(i => [i.kind, i.path, i.at])).toEqual([['duplicate', [0], 'A'], ['cycle', [1], 'B']]);
  });
});
