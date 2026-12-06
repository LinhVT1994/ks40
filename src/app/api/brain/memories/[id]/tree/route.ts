import { brainRoute } from '@/features/brain/server/route';
import { badRequest, preflight, reply, text } from '@/features/brain/server/http';
import { memoryTreeText, type BriefTree } from '@/features/brain/server/store';
import { findInTree, walkTree } from '@/features/brain/lib/memoryGraph';

type P = { id: string };

/**
 * The decision tree that starts at this memory: { memory, branches: [{ condition, node }] }, recursively along
 * "branch" links, and `issues`: where its conditions may lead to a wrong branch (overlap, gap, duplicate…). With ?q=<the case, in words> it also walks the tree for that case ("nhịp 9.6 m, có tải tập
 * trung") and finds the nodes whose words match:
 *   walk:    { steps: [{ condition, by: number|words|otherwise, memory }], done, end: memory, options }
 *   matches: [{ memory, conditions: [...] }]  (the conditions from the root down to it)
 * With ?format=text: the tree as a short plain-text outline instead (for a prompt; cheaper than the JSON), plus
 * what to fix in it, and the walk for ?q= as a last line. ?notes=false leaves each node's first words out, ?ids=true adds memory ids.
 */
export const GET = brainRoute<P>(async (req, viewer, { id }) => {
  const q = req.nextUrl.searchParams.get('q')?.trim() ?? '';
  if (q.length > 500) return badRequest('q is at most 500 characters');
  const sp = req.nextUrl.searchParams;
  const format = sp.get('format') ?? 'json';
  if (format !== 'json' && format !== 'text') return badRequest('format is json or text');
  const r = await memoryTreeText(viewer.id, id, { q, notes: sp.get('notes') !== 'false', ids: sp.get('ids') === 'true' });
  if (format === 'text') return text(r.text);
  const { tree, issues } = r;
  if (!q) return reply({ tree, issues });

  const brief = (t: BriefTree) => ({ id: t.memory.id, title: t.memory.title, kind: t.memory.kind });
  const follow = (path: number[]) => {
    const nodes = [tree];
    for (const i of path) nodes.push(nodes.at(-1)!.branches[i].node);
    return nodes;
  };
  const w = walkTree(tree, q);
  const walked = follow(w.steps.map(s => s.branch));
  return reply({
    tree, issues,
    walk: {
      steps: w.steps.map((s, i) => ({ condition: s.condition, by: s.by, memory: brief(walked[i + 1]) })),
      done: w.done, end: brief(walked.at(-1)!), options: w.options,
    },
    matches: findInTree(tree, q).slice(0, 10).map(m => {
      const nodes = follow(m.path);
      return { memory: brief(nodes.at(-1)!), conditions: m.path.map((b, i) => nodes[i].branches[b].condition) };
    }),
  });
});

export const OPTIONS = preflight;
