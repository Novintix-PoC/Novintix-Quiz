/**
 * The data of the retired features (Crossroads with Jury and Panel, L&D Courses, Team insights), which stays in the
 * database until the admin deletes it for good from Menu → Backup. Nothing else on the site reads these records.
 *   ct:*              Crossroads checks, launches, codes, answers, jury and insights
 *   panel:*           the one-off Panel
 *   ld:*              Courses, their questions, progress, tries, issues and certificate wording
 *   dash:insights:*   Dashboard Team insights reports
 *   qb:attempt:* with source 'course'   course module quizzes and final tests
 */
const GROUPS = [
  { key: 'crossroads', label: 'Crossroads (checks, launches, answers, Jury)', prefixes: ['ct:'] },
  { key: 'panel', label: 'Panel', prefixes: ['panel:'] },
  { key: 'courses', label: 'Courses (courses, questions, progress, issues)', prefixes: ['ld:'] },
  { key: 'courseTries', label: 'Course test attempts', attempts: true },
  { key: 'insights', label: 'Team insights reports', prefixes: ['dash:insights:'] },
];

async function keysOf(store, g) {
  if (g.attempts) return [...(await store.list({ prefix: 'qb:attempt:' }))].filter(([, a]) => a && a.source === 'course').map(([k]) => k);
  const out = [];
  for (const p of g.prefixes) out.push(...(await store.list({ prefix: p })).keys());
  return out;
}

export async function retiredCounts(store) {
  const groups = [];
  for (const g of GROUPS) groups.push({ key: g.key, label: g.label, count: (await keysOf(store, g)).length });
  return { groups, total: groups.reduce((n, g) => n + g.count, 0) };
}

export async function deleteRetired(store) {
  let n = 0;
  for (const g of GROUPS) {
    const keys = await keysOf(store, g);
    for (let i = 0; i < keys.length; i += 200) { await store.delete(keys.slice(i, i + 200)); }
    n += keys.length;
  }
  return n;
}
