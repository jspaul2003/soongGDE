'use strict';

// GFF3 carries plotted intervals. The annotated copy carries the full record.
// https://github.com/The-Sequence-Ontology/Specifications/blob/master/gff3.md
const AnnotationFiles=(()=>{
  function escapeField(s){
    return String(s).replace(/[\x00-\x1F\x7F%\u0085\u2028\u2029;=&,]/g,c=>encodeURIComponent(c));
  }
  function gff3(d){
    const title=currentLabel(d);
    const label=encodeURIComponent(title.trim().split(/\s/)[0]||'record').replace(/['()~]/g,
      c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
    const n=d.sequence.length,lines=['##gff-version 3','##sequence-region '+label+' 1 '+n];
    let total=0;
    for(const [i,a] of d.features.entries()){
      const attrs=['ID=feature'+(i+1),'Name='+escapeField(a.name),'stored_type='+escapeField(a.kind)];
      if(a.comment)attrs.push('Note='+escapeField(a.comment));
      if(a.direction===3)attrs.push('bidirectional=true');
      const color=a.segments.find(s=>s.kind!=='gap'&&/^#[a-f0-9]{6}$/i.test(s.color))?.color;
      if(color)attrs.push('color='+color);
      const note=attrs.join(';'),strand=['.','+','-','.'][a.direction]||'.';
      for(const {start,end,kind} of a.segments){
        if(kind==='gap')continue;
        // Keep original types as attributes. We cannot assume arbitrary labels
        // are ontology terms or invent reading phases missing from the source.
        const row=[label,'soongGDE','sequence_feature',start,end<start?end+n:end,'.',strand,'.',note].join('\t');
        total+=row.length+1;
        if(total>32*1024*1024)throw Error('The annotation tracks exceed the export limit. Save an annotated copy instead.');
        lines.push(row);
      }
    }
    if(lines.length===2)throw Error('There are no positioned annotations to export.');
    return lines.join('\n')+'\n';
  }
  function decode(text){
    try{return decodeURIComponent(text)}
    catch{throw Error('Invalid percent encoding in the GFF3 text.')}
  }
  function parse(value,record){
    if(value.length>4194304)throw Error('Paste up to 4 MiB of GFF3 at a time.');
    const lines=value.trim().split(/\r\n?|\n/),items=[],groups=new Map(),n=record.sequence.length;
    if(!/^##gff-version 3(?:\.[0-9]+)*$/.test(lines[0]))throw Error('Include the ##gff-version 3 header.');
    let label;
    function setLabel(id){
      const next=decode(id);
      if(!next.trim()||label!=null&&next!==label)throw Error('Import annotations for a single record at a time.');
      label=next;
    }
    for(let i=1;i<lines.length;i++){
      const line=lines[i],bad=()=>{throw Error(`Check the GFF3 annotation at line ${fmt(i+1)}.`)};
      if(line.startsWith('##FASTA')||line.startsWith('>'))throw Error('Paste only the GFF3 annotation rows, without FASTA text.');
      if(line.startsWith('##sequence-region ')){
        const [,id,min,max]=line.trim().split(/\s+/);
        if(!id||!/^\d+$/.test(min)||!/^\d+$/.test(max)||+min<1||+max<+min||+max>n)bad();
        setLabel(id);
      }
      if(!line.trim()||line.startsWith('#'))continue;
      const row=line.split('\t');
      if(row.length!==9||!row[2]||!['+','-','.','?'].includes(row[6]))bad();
      setLabel(row[0]);
      let start=+row[3],end=+row[4];
      if(!/^\d+$/.test(row[3])||!/^\d+$/.test(row[4])||start<1||start>n||end<start||
         (end>n&&(!record.circular||end>=start+n)))bad();
      if(end>n)end-=n;
      const attrs=new Map();
      for(const field of row[8].split(';')){
        if(!field||field==='.')continue;
        const pivot=field.indexOf('=');
        if(pivot<1)bad();
        attrs.set(field.slice(0,pivot),decode(field.slice(pivot+1)));
      }
      const key=attrs.get('ID'),kind=attrs.get('stored_type')||decode(row[2]);
      const name=attrs.get('Name')||key||kind;
      const direction=attrs.get('bidirectional')==='true'?3:({'+':1,'-':2}[row[6]]||0);
      const color=attrs.get('color')||'',comment=attrs.get('Note')||'';
      let entry=key&&groups.get(key);
      if(entry){
        if(entry.name!==name||entry.kind!==kind||entry.direction!==direction||
           entry.color!==color||entry.comment!==comment||entry.ranges.length>=64)bad();
      }else{
        entry={name,kind,direction,comment,color,ranges:[]};
        if(key)groups.set(key,entry);
        items.push(entry);
        if(items.length>20000)throw Error('Import up to 20,000 annotations at a time.');
      }
      entry.ranges.push([start,end]);
    }
    if(!items.length)throw Error('Include at least one row with nine tab-separated columns.');
    return {label,items};
  }
  return {gff3,parse};
})();
