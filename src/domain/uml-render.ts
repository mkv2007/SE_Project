import { Resvg } from '@resvg/resvg-js';
import { resolve } from 'node:path';
import type { UmlDiagram } from './schemas';

export function renderDiagramPng(diagram:UmlDiagram):Uint8Array {
  const factor=Math.min(2,2400/diagram.width,Math.sqrt(12_000_000/(diagram.width*diagram.height)));
  return new Resvg(diagram.svg,{fitTo:{mode:'width',value:Math.max(1,Math.round(diagram.width*factor))},font:{
    loadSystemFonts:false,fontFiles:[resolve('assets/NotoSans-Regular.ttf'),resolve('assets/NotoSans-Bold.ttf')],defaultFontFamily:'Noto Sans',
  }}).render().asPng();
}
