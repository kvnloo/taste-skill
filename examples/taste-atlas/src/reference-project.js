// Taste adapter for the engine's grouped reference lens. Existing work links store the shortlist.
import { groupReferences, referenceLens } from './engine/reference-lens.js';
export function adaptReferenceProject(data, title) {
  const rows = data.rows;
  const node = data.pickStore, prefix = `ref:${node}:`;
  const panel = referenceLens(rows, {
    async load() {
      const result = await fetch('/data/work-links.json', {cache:'no-store'});
      if (result.status === 404) return [];
      if (!result.ok) throw new Error('Selection storage unavailable');
      const { links } = await result.json();
      return links.filter(x => x.node === node && x.item.startsWith(prefix)).map(x => x.item.slice(prefix.length));
    },
    async save(id, selected) {
      const result = await fetch('/api/work-links', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ item: prefix + id, node, op: selected ? 'add' : 'remove' }) });
      if (!result.ok) throw new Error('Selection storage unavailable');
    },
  });
  const clusters = groupReferences(rows).map(([label, refs]) => ({label, refs: refs.map(row => ({id: row.id, title: row.title, thumb: row.image.replace(/^\/data\//, ''), url: row.source, author: row.author}))}));
  if (!document.querySelector('link[data-reference-style]')) {
    const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = './src/engine/reference-lens.css'; link.dataset.referenceStyle = ''; document.head.append(link);
  }
  return { title, kind:'STYLE REFERENCES', items:[], ids: new Set(rows.map(r => r.id)), n:`${rows.length} images`, html:'', pack:true, panel, clusters };
}
