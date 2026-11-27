import type { ProjectDocument, UmlDiagram } from './schemas';
import { buildUmlDiagrams } from './uml';
import { renderSrsMarkdown } from './srs';
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
export function markdownToHtml(markdown: string, diagrams:UmlDiagram[]=[]): string {
  let code=false,skipDiagramSource=false;
  return markdown.split(/\r?\n/).map(line => {
    const marker=line.match(/^<!-- uml:([a-z-]+) -->$/);
    if(marker){const diagram=diagrams.find(d=>d.id===marker[1]);if(diagram){skipDiagramSource=true;return `<figure class="uml-figure"><img src="data:image/svg+xml;base64,${Buffer.from(diagram.svg).toString('base64')}" alt="${escapeHtml(diagram.title)}"><figcaption>${escapeHtml(diagram.description)}</figcaption><details><summary>Editable PlantUML source</summary><pre>${escapeHtml(diagram.source)}</pre></details></figure>`;}return '';}
    if(line.startsWith('```')){code=!code;if(skipDiagramSource){if(!code)skipDiagramSource=false;return '';}return code?'<pre><code>':'</code></pre>';}
    if(skipDiagramSource)return '';
    if(code)return escapeHtml(line)+'\n';
    const heading = line.match(/^(#{1,6}) (.*)$/);
    if (heading) return `<h${heading[1]!.length}>${escapeHtml(heading[2]!)}</h${heading[1]!.length}>`;
    if (line.startsWith('- ')) return `<p class="bullet">&#8226; ${escapeHtml(line.slice(2))}</p>`;
    return line ? `<p>${escapeHtml(line)}</p>` : '';
  }).join('\n');
}
export function renderStandaloneHtml(title: string, markdown: string, diagrams:UmlDiagram[]=[]): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><style>body{font:15px/1.65 system-ui,sans-serif;color:#172c3b;max-width:920px;margin:48px auto;padding:0 24px;overflow-wrap:anywhere}h1,h2,h3,h4{line-height:1.3;break-after:avoid}h1{font-size:30px}h2{margin-top:42px;padding-top:20px;border-top:1px solid #d7e2e7}h3{margin-top:28px}h4{margin:24px 0 10px}.bullet{margin:5px 0 5px 20px}p{margin:12px 0}.uml-figure{margin:24px 0}.uml-figure img{width:100%;height:auto}.uml-figure figcaption{color:#627985;font-size:12px}pre{white-space:pre-wrap;font-size:11px;overflow-wrap:anywhere}@media print{body{margin:0;max-width:none;font-size:10pt}h2{break-before:auto}p{orphans:3;widows:3}.uml-figure details{display:none}@page{size:A4;margin:20mm}}</style></head><body>${markdownToHtml(markdown,diagrams)}</body></html>`;
}
export function renderSrsHtml(d:ProjectDocument):string {return renderStandaloneHtml(d.overview.title,renderSrsMarkdown(d),d.uml??buildUmlDiagrams(d));}
