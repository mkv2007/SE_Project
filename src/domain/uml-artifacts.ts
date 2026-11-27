import JSZip from 'jszip';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { UmlDiagram } from './schemas';
import { renderDiagramPng } from './uml-render';

const readme='UML diagrams\n\nEach view has an SVG image, PNG image and editable PlantUML (.puml) source.\nDiagrams are derived from the project SRS. Design assumptions and requirement links are in diagrams.json.\nSVGs and PNGs render locally without Java or an external service. The PlantUML source can be edited in a compatible tool.\n';
const manifest=(diagrams:UmlDiagram[])=>JSON.stringify(diagrams.map(({svg,source,...metadata})=>({...metadata,svgFile:`${metadata.id}.svg`,pngFile:`${metadata.id}.png`,sourceFile:`${metadata.id}.puml`})),null,2);
export function addUmlToZip(zip:JSZip,diagrams:UmlDiagram[]):void {
  for(const diagram of diagrams){zip.file(`uml/${diagram.id}.svg`,diagram.svg);zip.file(`uml/${diagram.id}.png`,renderDiagramPng(diagram));zip.file(`uml/${diagram.id}.puml`,diagram.source);}
  zip.file('uml/diagrams.json',manifest(diagrams));zip.file('uml/README.txt',readme);
}
export async function createUmlZip(diagrams:UmlDiagram[]):Promise<Uint8Array>{const zip=new JSZip();addUmlToZip(zip,diagrams);return zip.generateAsync({type:'uint8array'});}
export async function writeUmlFiles(directory:string,diagrams:UmlDiagram[]):Promise<void>{
  const destination=join(directory,'uml');await mkdir(destination,{recursive:true});
  for(const diagram of diagrams){await writeFile(join(destination,diagram.id+'.svg'),diagram.svg);await writeFile(join(destination,diagram.id+'.png'),renderDiagramPng(diagram));await writeFile(join(destination,diagram.id+'.puml'),diagram.source);}
  await writeFile(join(destination,'diagrams.json'),manifest(diagrams));await writeFile(join(destination,'README.txt'),readme);
}
