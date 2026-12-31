// Spreadsheet copies commonly carry both a table and a screenshot. Prefer the cells.
export function tableFromClipboard(data) {
  const markup=data?.getData('text/html')||'';
  if (/<table\b/i.test(markup)) {
    const template=document.createElement('template');
    template.innerHTML=markup;
    const table=template.content.querySelector('table');
    if (table?.rows.length) {
      const others=template.content.cloneNode(true);
      others.querySelectorAll('table,style,script').forEach(el=>el.remove());
      // Let the editor parse mixed documents, preserving text outside the table.
      if(others.textContent.trim() || template.content.querySelectorAll('table').length>1)return null;
      table.querySelectorAll('style,script,template').forEach(el=>el.remove());
      return tableNode([...table.rows].map(row=>[...row.cells].map(cell=>{
        for(const br of cell.querySelectorAll('br'))br.replaceWith('\n');
        for(const p of cell.querySelectorAll('p,div'))p.append('\n');
        return {text:cell.textContent.trim(),header:cell.tagName==='TH',
          colspan:cell.colSpan,rowspan:cell.rowSpan};
      })));
    }
  }
  const text=data?.getData('text/plain')||'';
  if(!text.includes('\t'))return null;
  return tableNode(splitTSV(text).map(row=>row.map(text=>({text}))));
}

export function splitTSV(text) {
  const rows=[];
  let row=[],value='',quoted=false;
  const source=text.replace(/\r\n?/g,'\n').replace(/\n$/,'');
  for(let i=0;i<source.length;i++){
    const ch=source[i];
    if(ch==='"' && quoted && source[i+1]==='"'){value+='"';i++;}
    else if(ch==='"' && (quoted || !value))quoted=!quoted;
    else if(!quoted && (ch==='\n'||ch==='\t')){
      row.push(value);value='';
      if(ch==='\n'){rows.push(row);row=[];}
    }else value+=ch;
  }
  row.push(value);rows.push(row);
  return rows;
}

function tableNode(rows) {
  return {type:'table',content:rows.filter(row=>row.length).map(row=>({
    type:'tableRow',content:row.map(({text,header,colspan=1,rowspan=1})=>({
      type:header?'tableHeader':'tableCell',attrs:{colspan,rowspan},
      content:text.split('\n').map(line=>({type:'paragraph',content:line?[{type:'text',text:line}]:[]}))
    }))
  }))};
}

export function photoFiles(data) {
  if(!data)return [];
  const files=Array.from(data.files||[]);
  if(files.length)return files;
  return Array.from(data.items||[]).filter(i=>i.kind==='file'&&i.type.startsWith('image/'))
    .map(i=>i.getAsFile()).filter(Boolean);
}
