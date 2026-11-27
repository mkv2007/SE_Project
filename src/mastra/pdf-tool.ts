import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { ProjectDocument, UmlDiagram } from '../domain/schemas';
import { buildUmlDiagrams } from '../domain/uml';
import { renderDiagramPng } from '../domain/uml-render';
import { renderSrsMarkdown } from '../domain/srs';

export async function createPdf(title: string, markdown: string, diagrams:UmlDiagram[]=[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const font = await pdf.embedFont(await readFile(resolve('assets/NotoSans-Regular.ttf')), { subset: true });
  const bold = await pdf.embedFont(await readFile(resolve('assets/NotoSans-Bold.ttf')), { subset: true });
  pdf.setTitle(title); pdf.setAuthor('SE_PROJECT'); pdf.setProducer('SE_PROJECT E-commerce Requirements Generator');
  const W = 595.28, H = 841.89, margin = 48, maxWidth = W - 2 * margin;
  let page = pdf.addPage([W, H]), y = H - 54, number = 1;
  const footer = () => {
    page.drawLine({ start: { x: margin, y: 40 }, end: { x: page.getWidth() - margin, y: 40 }, color: rgb(.82, .87, .88), thickness: .6 });
    page.drawText(`SE_PROJECT | E-commerce SRS | Proposed specification | ${number}`, { x: margin, y: 26, size: 7, font, color: rgb(.35, .42, .46) });
  };
  const nextPage = () => { footer(); page = pdf.addPage([W, H]); y = H - 54; number++; };
  let skipDiagram=false,sourceCode=false;
  for (const source of markdown.split(/\r?\n/)) {
    const marker=source.match(/^<!-- uml:([a-z-]+) -->$/);
    if(marker){
      const diagram=diagrams.find(d=>d.id===marker[1]);
      if(!diagram) throw new Error(`The PDF is missing UML diagram ${marker[1]}.`);
      footer();
      const diagramWidth=diagram.width>1250?1191:842,drawWidth=diagramWidth-2*margin;
      const drawHeight=drawWidth*diagram.height/diagram.width,diagramHeight=Math.max(595,Math.ceil(drawHeight+145));
      page=pdf.addPage([diagramWidth,diagramHeight]);number++;
      page.drawText(diagram.title,{x:margin,y:diagramHeight-48,size:16,font:bold,color:rgb(.06,.25,.28)});
      const png=await pdf.embedPng(renderDiagramPng(diagram));
      page.drawImage(png,{x:margin,y:diagramHeight-75-drawHeight,width:drawWidth,height:drawHeight});
      footer();page=pdf.addPage([W,H]);number++;y=H-54;
      skipDiagram=true;continue;
    }
    if(source.startsWith('```')){sourceCode=!sourceCode;if(skipDiagram&&!sourceCode)skipDiagram=false;continue;}
    if(skipDiagram)continue;
    if (!source.trim()) { y -= 6; continue; }
    const heading = source.match(/^(#{1,6}) /);
    const level = heading?.[1]?.length ?? 0;
    const size = level === 1 ? 19 : level === 2 ? 14 : level === 3 ? 11 : level ? 10 : 9;
    const face = level ? bold : font;
    const lineHeight = size * 1.5;
    if (level) { y -= level <= 2 ? 13 : 7; if (y < 110) nextPage(); }
    const text = source.replace(/^#{1,6} /, '').replace(/\t/g, '    ').replace(/[^\P{C}\n]/gu, '');
    // Wrap by measured glyph width; split long words/URLs without losing text.
    const words = text.split(/\s+/);
    let line = '';
    const draw = () => { if (y < 58 + lineHeight) nextPage(); page.drawText(line, { x: margin, y, size, font: face, color: level ? rgb(.06, .25, .28) : rgb(.13, .19, .24) }); y -= lineHeight; line = ''; };
    for (const word of words) {
      if (line && face.widthOfTextAtSize(line + ' ' + word, size) > maxWidth) draw();
      let remaining = word;
      while (face.widthOfTextAtSize(remaining, size) > maxWidth) {
        let fit = 1;
        while (fit < remaining.length && face.widthOfTextAtSize(remaining.slice(0, fit + 1), size) <= maxWidth) fit++;
        if (line) draw(); line = remaining.slice(0, fit); draw(); remaining = remaining.slice(fit);
      }
      line += (line ? ' ' : '') + remaining;
    }
    if (line) draw();
  }
  footer();
  return pdf.save();
}
export async function createSrsPdf(document:ProjectDocument):Promise<Uint8Array>{
  return createPdf(document.overview.title,renderSrsMarkdown(document),document.uml??buildUmlDiagrams(document));
}
