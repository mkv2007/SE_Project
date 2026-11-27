import { cleanStep, umlDiagramSchema, type ProjectDocument, type UmlDiagram } from './schemas';

// Diagrams are compiled from validated specification data, never executable
// model-supplied diagram code. Rendering is local and does not send ideas away.
const xml = (s: string) => s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
const plain = (s: string) => s.replace(/[^\p{L}\p{N}\p{M} .,:;()/_+?=\-]/gu, ' ').replace(/\s+/g, ' ').trim();
const q = (s: string) => `"${plain(s).slice(0, 800)}"`;
const member = (s:string) => plain(s.replace(/\[\]/g,'___ARRAY___')).replace(/___ARRAY___/g,'[]');
const short = (s: string, max = 100) => s.length > max ? s.slice(0, max - 3) + '...' : s;
const wrap = (s: string, chars: number, maxLines = 4) => {
  const words = s.replace(/[\r\n\t]/g, ' ').split(/\s+/), result: string[] = []; let line = '';
  for (const word of words) {
    let tail = word;
    if (line && line.length + word.length + 1 > chars) { result.push(line); line = ''; }
    while (tail.length > chars) { result.push(tail.slice(0, chars)); tail = tail.slice(chars); }
    line += (line ? ' ' : '') + tail;
  }
  if (line) result.push(line);
  if (result.length > maxLines) return [...result.slice(0, maxLines - 1), short(result.slice(maxLines - 1).join(' '), chars)];
  return result;
};
const text = (x: number, y: number, value: string, width: number, size = 15, center = false, maxLines = 4) => {
  const lines = wrap(value, Math.max(8, Math.floor(width / size)), maxLines);
  return `<text x="${x}" y="${y}" font-size="${size}"${center ? ' text-anchor="middle"' : ''}><title>${xml(value)}</title>${lines.map((line, i) => `<tspan x="${x}" dy="${i ? size + 5 : 0}">${xml(line)}</tspan>`).join('')}</text>`;
};
const line = (x1: number, y1: number, x2: number, y2: number, arrow = false, dashed = false) => `<path d="M${x1} ${y1} L${x2} ${y2}" fill="none" stroke="#52717c" stroke-width="1.8"${arrow ? ' marker-end="url(#arrow)"' : ''}${dashed ? ' stroke-dasharray="7 5"' : ''}/>`;
const path = (points: string, dashed = false) => `<path d="${points}" fill="none" stroke="#52717c" stroke-width="1.8" marker-end="url(#arrow)"${dashed ? ' stroke-dasharray="7 5"' : ''}/>`;
const box = (x: number, y: number, w: number, h: number, label: string, stereotype = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${stereotype ? 0 : 14}" fill="#eff8f7" stroke="#23868a" stroke-width="1.6"/>${stereotype ? text(x + w/2, y + 24, `«${stereotype}»`, w - 30, 12, true, 1) : ''}${text(x + w/2, y + (stereotype ? 49 : 27), label, w - 30, 15, true, 3)}`;
const actor = (x: number, y: number, label: string) => `<circle cx="${x}" cy="${y}" r="12" fill="white" stroke="#23868a" stroke-width="2"/>${line(x,y+12,x,y+47)}${line(x-23,y+25,x+23,y+25)}${line(x,y+47,x-22,y+73)}${line(x,y+47,x+22,y+73)}${text(x,y+96,label,220,14,true,3)}`;
const svg = (title: string, width: number, height: number, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${xml(title)}"><title>${xml(title)}</title><defs><marker id="arrow" markerWidth="10" markerHeight="8" refX="9" refY="4" orient="auto"><path d="M0 0 L9 4 L0 8" fill="none" stroke="#52717c" stroke-width="1.4"/></marker></defs><rect width="100%" height="100%" fill="white"/><g font-family="Noto Sans,Segoe UI,Arial,sans-serif" fill="#203a45">${text(35,35,title,width-70,20)}${body}${text(35,height-18,'Proposed from SRS; abbreviated labels. See SRS and editable source for details.',width-70,11,false,1)}</g></svg>`;
const source = (title: string, lines: string[]) => ['@startuml', 'skinparam shadowing false', 'skinparam defaultFontName SansSerif', `title ${plain(title)}`, ...lines, '@enduml'].join('\n');
const union = (lists: string[][]) => [...new Set(lists.flat())].sort();
type DiagramInput = Omit<UmlDiagram, 'svg'> & { body: string };
const diagram = ({ body, ...data }: DiagramInput): UmlDiagram => umlDiagramSchema.parse({...data, svg: svg(data.title,data.width,data.height,body)});

function useCaseDiagram(d: ProjectDocument): UmlDiagram {
  const roles=d.overview.roles.map(r=>({name:r.name})), cases=d.details.useCases;
  // Older specifications can name supporting actors together. Preserve those
  // associations rather than failing when an existing project is opened.
  for(const u of cases)if(!roles.some(r=>u.actor.toLowerCase().includes(r.name.toLowerCase())))roles.push({name:u.actor});
  const height=Math.max(roles.length*150+140,cases.length*125+150,530), width=1100;
  const roleY=(i:number)=>130+i*(height-330)/Math.max(1,roles.length-1);
  const caseY=(i:number)=>190+i*(height-320)/Math.max(1,cases.length-1);
  const background=`<rect x="350" y="65" width="710" height="${height-130}" rx="8" fill="#fbfdfd" stroke="#a4bfc4"/>${text(705,95,d.overview.title,650,15,true,2)}`;
  let edges='',body='';
  const src=['left to right direction',...roles.map((r,i)=>`actor ${q(r.name)} as A${i}`),`rectangle ${q(d.overview.title)} {`,...cases.map((u,i)=>`  usecase ${q(`${u.id}: ${u.title}`)} as U${i}`),'}'];
  cases.forEach((u,i)=>{
    const matched=roles.map((r,j)=>({r,j})).filter(({r})=>u.actor.toLowerCase().includes(r.name.toLowerCase()));
    for(const {j} of matched){edges+=line(185,roleY(j)+27,470,caseY(i));src.push(`A${j} -- U${i}`);}
    body+=`<ellipse cx="750" cy="${caseY(i)}" rx="280" ry="48" fill="#eff8f7" stroke="#23868a" stroke-width="1.6"/>${text(750,caseY(i)-14,`${u.id}: ${u.title}`,500,15,true,3)}`;
  });
  body+=roles.map((r,i)=>actor(155,roleY(i),r.name)).join('');
  return diagram({id:'use-case',kind:'use-case',title:'Use case diagram',description:'Actors and their interactions with the project system boundary, using the exact roles and use cases in the SRS.',requirementIds:union(cases.map(u=>u.requirementIds)),assumptions:[],source:source('Use cases - '+d.overview.title,src),width,height,body:background+edges+body});
}

const norm=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]/g,'').replace(/ies$/,'y').replace(/s$/,'');
function classDiagram(d: ProjectDocument): UmlDiagram {
  const entities=d.details.dataEntities;let y=90;
  const nodes=entities.map((e,i)=>{const node={entity:e,id:`E${i}`,x:40,y,h:70+e.fields.reduce((total,f)=>total+wrap('+ '+f,47,3).length*19+8,0)};y+=node.h+55;return node;});
  const relations:{from:number;to:number;field:string;optional:boolean;many:boolean;unique:boolean}[]=[];
  entities.forEach((e,i)=>e.fields.forEach(field=>{
    const fieldName=field.split(/[:(\s]/)[0]||'';
    const target=norm(fieldName.replace(/[_-]?(?:uuids?|ids?|skus?|codes?|refs?)$/i,''));
    let index=entities.findIndex((other,j)=>i!==j&&target.length>2&&norm(other.name)===target);
    if(index<0){const matches=entities.map((other,j)=>({other,j})).filter(({other,j})=>i!==j&&new RegExp('\\b'+other.name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\s+(?:ids?|skus?|codes?|references?)\\b','i').test(field));if(matches.length===1)index=matches[0]!.j;}
    if(index>=0)relations.push({from:i,to:index,field:fieldName,optional:/optional|nullable|\?/i.test(field),many:/ids$/i.test(fieldName)||/\[\]|\b(?:array|list|collection|set)\b/i.test(field),unique:/\bunique\b/i.test(field)});
  }));
  let edges='',body='';
  const src=nodes.flatMap(n=>[`class ${q(n.entity.name)} as ${n.id} {`,...n.entity.fields.map(f=>`  + ${member(f).slice(0,800)}`),'}']);
  relations.forEach((r,i)=>{
    const from=nodes[r.from]!,to=nodes[r.to]!,lane=790+(i%14)*19;
    const outgoing=relations.filter(x=>x.from===r.from),incoming=relations.filter(x=>x.to===r.to);
    const sy=from.y+55+(outgoing.indexOf(r)+1)*(from.h-55)/(outgoing.length+1),ty=to.y+55+(incoming.indexOf(r)+1)*(to.h-55)/(incoming.length+1);
    const fromMultiplicity=r.unique?'0..1':'0..*',toMultiplicity=r.many?'0..*':r.optional?'0..1':'1';
    edges+=`<g><title>${xml(`${from.entity.name}.${r.field} references ${to.entity.name}`)}</title>${path(`M740 ${sy} H${lane} V${ty} H740`)}${text(746,sy-9,fromMultiplicity,55,11)}${text(746,ty+18,toMultiplicity,55,11)}${text(lane+8,(sy+ty)/2,r.field,1080-lane,11,false,2)}</g>`;
    src.push(`${from.id} "${fromMultiplicity}" --> "${toMultiplicity}" ${to.id} : ${plain(r.field)}`);
  });
  nodes.forEach(n=>{
    body+=`<rect x="40" y="${n.y}" width="700" height="${n.h}" fill="#fff" stroke="#23868a" stroke-width="1.6"/><rect x="40" y="${n.y}" width="700" height="55" fill="#eff8f7" stroke="#23868a"/>${text(390,n.y+34,n.entity.name,650,18,true,1)}`;
    let fieldY=n.y+80;n.entity.fields.forEach(f=>{body+=text(58,fieldY,'+ '+f,660,14,false,3);fieldY+=wrap('+ '+f,47,3).length*19+8;});
  });
  return diagram({id:'classes',kind:'class',title:'Domain class diagram',description:'Logical domain classes and their attributes from the SRS data entities. Associations are drawn only where a field name identifies another entity.',requirementIds:union(entities.map(e=>e.requirementIds)),assumptions:['Foreign-key-like fields imply proposed associations. Explicit array, optional and unique markers determine multiplicities; other scalar references assume many-to-one. These are logical domain classes; implementation methods are not invented.'],source:source('Domain classes - '+d.overview.title,src),width:1100,height:Math.ceil(y+30),body:edges+body});
}

function principalUseCase(d:ProjectDocument) {
  return [...d.details.useCases].sort((a,b)=>{
    const score=(u:typeof a)=> (/(checkout|place.*order|purchase|buy|order placement)/i.test(u.title)?10:0)+( /customer|shopper|guest|buyer/i.test(u.actor)?2:0);
    return score(b)-score(a);
  })[0]!;
}
function sequenceDiagram(d:ProjectDocument):UmlDiagram {
  const u=principalUseCase(d);
  const external=d.details.interfaces.find(i=>i.type==='software'&&/checkout|carrier|provider|gateway/i.test(i.name));
  const hasExternal=Boolean(external&&u.steps.some(step=>/^(?:the )?(?:external|hosted|carrier|provider)/i.test(cleanStep(step))));
  const width=hasExternal?1480:1100;let y=180;
  const messages:{from:number;to:number;label:string;dashed?:boolean}[]=[{from:0,to:1,label:u.trigger},{from:1,to:2,label:`${u.id}: ${u.title}`}];
  u.steps.forEach((step,i)=>{
    const value=cleanStep(step);
    const userAction=/^(?:the )?(?:(?:registered )?customer|shopper|guest|merchant|admin|user|buyer)\b/i.test(value)||d.overview.roles.some(r=>value.toLowerCase().startsWith(r.name.toLowerCase()));
    const externalAction=hasExternal&&/^(?:the )?(?:external|hosted|carrier|provider)/i.test(value);
    if(externalAction){messages.push({from:2,to:3,label:'Delegate to the external integration (proposed)'},{from:3,to:3,label:`${i+1}. ${value}`},{from:3,to:2,label:'Integration outcome (proposed)',dashed:true});}
    else messages.push({from:userAction?0:2,to:userAction?1:/display|redirect|render|show/i.test(value)?1:2,label:`${i+1}. ${value}`});
  });
  messages.push({from:2,to:1,label:u.postconditions.join(' '),dashed:true},{from:1,to:0,label:'Present the use-case outcome',dashed:true});
  const primaryActor=d.overview.roles.find(r=>u.actor.toLowerCase().includes(r.name.toLowerCase()))?.name??u.actor;
  let body='',mainStart=180,src=[`actor ${q(primaryActor)} as A`,'boundary "User interface" as UI','control "Application" as APP',...(hasExternal?[`participant ${q(external!.name)} as EXT`]:[]),`A -> UI : ${plain(u.trigger)}`,`UI -> APP : ${plain(u.title)}`,'alt Main success flow'];
  const xs=hasExternal?[140,470,820,1170]:[140,470,820],aliases=['A','UI','APP','EXT'];
  messages.forEach((m,i)=>{
    if(i===2){mainStart=y;y+=35;}
    const maxWidth=m.from===m.to?240:Math.abs(xs[m.to]!-xs[m.from]!)-30;
    const rows=wrap(m.label,Math.floor(maxWidth/14),4).length,space=Math.max(75,rows*19+(m.from===m.to?58:42));
    const left=Math.min(xs[m.from]!,xs[m.to]!)+15;
    body+=text(m.from===m.to?xs[m.from]!+12:left,y,m.label,maxWidth,14,false,4);
    const yy=y+rows*19+6;
    body+=m.from===m.to?path(`M${xs[m.from]} ${yy} H${xs[m.from]!+235} V${yy+17} H${xs[m.to]}`):line(xs[m.from]!,yy,xs[m.to]!,yy,true,m.dashed);
    if(i>=2)src.push(`${aliases[m.from]} ${m.dashed?'-->':'->'} ${aliases[m.to]} : ${plain(m.label)}`);
    y+=space;
  });
  const exceptionY=y+25;
  const exceptionText=u.exceptions.join(' '),exceptionRows=wrap(exceptionText,Math.floor(300/14),4).length;
  const errorArrow=exceptionY+55+exceptionRows*19+6,outcomeTextY=errorArrow+42,outcomeArrow=outcomeTextY+44,exceptionHeight=outcomeArrow-exceptionY+35;
  body+=`<rect x="55" y="${exceptionY}" width="${width-90}" height="${exceptionHeight}" fill="#fff9ef" stroke="#b89866"/>`;
  body+=xs.map(x=>line(x,exceptionY,x,exceptionY+exceptionHeight,false,true)).join('');
  body+=text(72,exceptionY+23,'else [stated exception]',width-160,13)+text(485,exceptionY+55,exceptionText,300,14,false,4)+line(820,errorArrow,470,errorArrow,true,true);
  body+=text(155,outcomeTextY,'Present exception outcome',300,14,false,2)+line(470,outcomeArrow,140,outcomeArrow,true,true);
  src.push('else Stated exception',`APP --> UI : ${plain(u.exceptions.join(' '))}`,'UI --> A : Present exception outcome','end');
  const height=exceptionY+exceptionHeight+65;
  let lives=`<rect x="55" y="${mainStart}" width="${width-90}" height="${exceptionY+exceptionHeight-mainStart}" fill="none" stroke="#a4bfc4"/>${text(72,mainStart+20,'alt [main success flow]',width-160,13)}`;xs.forEach(x=>{lives+=line(x,160,x,height-60,false,true);});
  lives+=box(50,65,180,95,primaryActor)+box(350,65,240,95,'User interface','boundary')+box(700,65,240,95,'Application','control');
  if(hasExternal)lives+=box(1050,65,240,95,external!.name,'external');
  return diagram({id:'sequence',kind:'sequence',title:'Sequence diagram',description:`Primary interaction sequence for ${u.id}: ${u.title}. Main-flow steps and stated exception outcomes are preserved from that use case.`,requirementIds:u.requirementIds,assumptions:['A user-interface boundary and application control are proposed logical participants. Internal steps are self-messages. External delegation/outcome messages are proposed integration boundaries, not assertions about concrete network calls or provider internals.'],source:source(`${u.id} - ${u.title}`,src),width,height,body:lives+body});
}
function activityDiagram(d:ProjectDocument):UmlDiagram {
  const u=principalUseCase(d),width=1100;let y=120,body=`<circle cx="350" cy="80" r="12" fill="#203a45"/>`;
  const src=['start',...u.steps.map(step=>`: ${plain(cleanStep(step)).replace(/;/g,',')};`),'if (Outcome?) then (success)',`: ${plain(u.postconditions.join(' ')).replace(/;/g,',')};`,'else (exception)',`: ${plain(u.exceptions.join(' ')).replace(/;/g,',')};`,'endif','stop'];
  u.steps.forEach((step,i)=>{
    const value=cleanStep(step),h=38+wrap(value,34,4).length*20;
    body+=line(350,y-28,350,y,true)+box(65,y,570,h,`${i+1}. ${value}`);y+=h+28;
  });
  const cy=y+20;body+=line(350,y-28,350,cy-30,true)+`<path d="M350 ${cy-30} L440 ${cy} L350 ${cy+30} L260 ${cy} Z" fill="#fff9ef" stroke="#b89866"/>${text(350,cy+5,'Outcome?',150,14,true,1)}`;
  const outcomeY=cy+90,boxH=140,endY=outcomeY+boxH+75;
  body+=line(350,cy+30,350,outcomeY,true)+text(365,cy+62,'[success]',130,12)+path(`M440 ${cy} H820 V${outcomeY}`)+text(650,cy-10,'[exception]',160,12);
  body+=box(65,outcomeY,570,boxH,u.postconditions.join(' '))+box(680,outcomeY,340,boxH,u.exceptions.join(' '));
  body+=path(`M350 ${outcomeY+boxH} V${endY} H535`)+path(`M850 ${outcomeY+boxH} V${endY} H565`)+`<circle cx="550" cy="${endY}" r="15" fill="white" stroke="#203a45" stroke-width="2"/><circle cx="550" cy="${endY}" r="9" fill="#203a45"/>`;
  return diagram({id:'activity',kind:'activity',title:'Activity diagram',description:`Activity flow for ${u.id}: ${u.title}, including successful completion and the use case's exception outcomes.`,requirementIds:u.requirementIds,assumptions:['The outcome decision summarizes exceptions across the use case. Detailed validation points remain defined by the use-case steps and requirement acceptance criteria.'],source:source(`${u.id} activity - ${u.title}`,src),width,height:endY+65,body});
}
function componentDiagram(d:ProjectDocument):UmlDiagram {
  const modules=d.overview.modules,interfaces=d.details.interfaces.filter(i=>i.type!=='user');
  const height=Math.max(580,modules.length*115+180,interfaces.length*130+260),width=1360;
  const ui={x:35,y:height/2-55,w:250,h:100},data={x:1010,y:height-170,w:300,h:100};
  const positions=modules.map((m,i)=>({module:m,x:420,y:90+i*115,w:440,h:100}));
  const src=['left to right direction','component "User interface" as UI <<boundary>>','component "Persistent data" as DATA <<database>>',...modules.map((m,i)=>`component ${q(m.name)} as M${i}`),...interfaces.map((it,i)=>`component ${q(it.name)} as I${i} <<interface>>`)];
  let edges='',body=box(ui.x,ui.y,ui.w,ui.h,'User interface','boundary')+box(data.x,data.y,data.w,data.h,'Persistent data','database');
  positions.forEach((p,i)=>{
    edges+=path(`M${ui.x+ui.w} ${ui.y+ui.h/2} H${320+(i%7)*10} V${p.y+p.h/2} H${p.x}`,true);
    src.push(`UI ..> M${i} : uses`);
    const moduleIds=d.functionalRequirements.filter(r=>r.module.toLowerCase()===p.module.name.toLowerCase()).map(r=>r.id);
    if(d.details.dataEntities.some(e=>e.requirementIds.some(id=>moduleIds.includes(id)))){
      edges+=path(`M${p.x+p.w} ${p.y+p.h/2} H${900+i*10} V${data.y+data.h/2} H${data.x}`,true);src.push(`M${i} ..> DATA : persists`);
    }
    body+=box(p.x,p.y,p.w,p.h,p.module.name,'component');
  });
  interfaces.forEach((it,i)=>{
    const iy=90+i*130;body+=box(1010,iy,300,100,it.name,'interface');
    const firstLinked=d.functionalRequirements.find(r=>it.requirementIds.includes(r.id));
    const mi=modules.findIndex(m=>m.name.toLowerCase()===firstLinked?.module.toLowerCase());
    if(mi>=0){const p=positions[mi]!;edges+=path(`M860 ${p.y+p.h/2} H${970+i*7} V${iy+50} H1010`,true);src.push(`M${mi} ..> I${i} : uses contract`);}
  });
  return diagram({id:'components',kind:'component',title:'Component diagram',description:'Proposed logical organization of the defined commerce modules, interface contracts and persistent data. Dependencies use shared requirement links rather than invented network calls.',requirementIds:d.functionalRequirements.map(r=>r.id),assumptions:['The user interface and persistent-data component are logical design boundaries. A dependency is proposed where a module and data entity/interface share a requirement. This is not a deployment diagram or a claim that modules are separate services.'],source:source('Logical components - '+d.overview.title,src),width,height,body:edges+body});
}

export function buildUmlDiagrams(d:ProjectDocument):UmlDiagram[] {
  const diagrams=[useCaseDiagram(d),classDiagram(d),sequenceDiagram(d),activityDiagram(d),componentDiagram(d)];
  const known=new Set([...d.functionalRequirements,...d.nonfunctionalRequirements].map(r=>r.id));
  for(const item of diagrams){
    if(!item.source.startsWith('@startuml\n')||!item.source.endsWith('\n@enduml')||/\n\s*!/.test(item.source))throw new Error('Invalid generated UML source.');
    for(const id of item.requirementIds)if(!known.has(id))throw new Error(`UML references unknown requirement ${id}.`);
    if(/<script\b|<foreignObject\b|<[^>]+\son[a-z]+\s*=/i.test(item.svg))throw new Error('Active SVG content is not permitted.');
  }
  return diagrams;
}
export function withUml(d:ProjectDocument):ProjectDocument { return {...d,uml:buildUmlDiagrams(d)}; }
