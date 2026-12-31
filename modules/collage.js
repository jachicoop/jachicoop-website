import {Node} from '@tiptap/core';
import {el,button,modal} from './dom.js';
import {renderCollage} from '../post-body.mjs';

// Grouped photos remain separate files. Only layout, crop and ordering live in this node.
export function collageNode(drafts){
  return Node.create({
    name:'collage', inline:true, group:'inline', atom:true, selectable:true, draggable:true,
    addAttributes(){
      return {photos:{default:[]}, layout:{default:'auto'}, gap:{default:6}, width:{default:90}, alignment:{default:'center'}};
    },
    renderHTML({node}){
      const span=document.createElement('span');
      span.innerHTML=renderCollage(node.attrs,drafts);
      return span.firstElementChild || span;
    },
    addNodeView(){
      return ({node,editor,getPos})=>{
        const dom=el('span','','collage-editor');
        dom.contentEditable='false';
        dom.tabIndex=0;
        dom.setAttribute('role','button');
        dom.setAttribute('aria-label','콜라주 편집');
        dom.innerHTML=renderCollage(node.attrs,drafts);
        dom.append(el('small','콜라주 편집'));
        const open=()=>configureGroup(editor,drafts,getPos(),node.attrs,true);
        dom.onclick=open;
        dom.onkeydown=e=>{if(e.key==='Enter')open();};
        return {dom,stopEvent:e=>e.type==='click'||e.type==='keydown'};
      };
    },
  });
}

export function configureGroup(editor,drafts,pos,attrs,existing=false){
  const data=structuredClone({layout:'auto',gap:6,width:90,alignment:'center',...attrs});
  const d=modal('사진 배치','collage-dialog');
  const options=el('div','','edit-shelf');
  const preview=el('div','','group-preview');
  const rows=el('div');
  let dragged;
  function choose(key,label,values){
    const name=el('label',label+' ');
    const sel=el('select');
    for (const [value,text] of Object.entries(values))sel.add(new Option(text,value));
    sel.value=data[key];
    sel.onchange=()=>{data[key]=sel.value;paint();};
    name.append(sel);
    options.append(name);
  }
  choose('layout','배치',{single:'개별 삽입',auto:'자동',two:'2열',three:'3열',grid:'격자',mix:'혼합'});
  choose('alignment','정렬',{left:'왼쪽',center:'가운데',right:'오른쪽'});
  choose('gap','간격',{0:'없음',4:'4px',6:'6px',10:'10px',16:'16px'});
  choose('width','너비',{50:'50%',65:'65%',75:'75%',90:'90%',100:'100%'});
  function paint(){
    preview.innerHTML=renderCollage(data,drafts);
  }
  function move(i,j){
    if(j<0 || j>=data.photos.length)return;
    data.photos.splice(j,0,data.photos.splice(i,1)[0]);
    refresh();
  }
  function refresh(){
    rows.replaceChildren();
    data.photos.forEach((item,i)=>{
      const row=el('div','','tile-row');
      const img=el('img');
      img.src=item.src;
      img.draggable=false;
      row.draggable=true;
      row.ondragstart=()=>{dragged=i;};
      row.ondragover=e=>e.preventDefault();
      row.ondrop=e=>{e.preventDefault();if(dragged!=null)move(dragged,i);dragged=null;};
      const alt=el('input');
      alt.value=item.alt||'';
      alt.maxLength=150;
      alt.placeholder='사진 속 장면을 설명해 주세요';
      alt.setAttribute('aria-label',(i+1)+'번째 사진 설명');
      alt.oninput=()=>{item.alt=alt.value;};
      const upload=el('input');
      upload.type='file';
      upload.accept='image/png,image/webp,image/jpeg';
      upload.hidden=true;
      upload.onchange=async()=>{
        if(!upload.files.length)return;
        const f=upload.files[0],src=URL.createObjectURL(f);
        try {
          drafts.set(src,{file:await window.jachicoopImages.preparePhoto(f,src)});
          item.src=src;
          item.alt='';
          refresh();
        } catch(e){URL.revokeObjectURL(src);alert(e.message);}
      };
      row.append(img,alt,button('↑',()=>move(i,i-1)),button('↓',()=>move(i,i+1)),button(item.cover?'✓ 대표':'대표',()=>{
        const next=!item.cover;
        data.photos.forEach(p=>{p.cover=false;});
        item.cover=next;
        refresh();
      }),button('교체',()=>upload.click()),upload,button('삭제',()=>{
        data.photos.splice(i,1);
        refresh();
      }));
      for(const k of ['x','y']){
        const range=el('input');
        range.type='range';
        range.title=k==='x'?'좌우 위치':'상하 위치';
        range.setAttribute('aria-label',range.title);
        range.value=item[k]??50;
        range.oninput=()=>{item[k]=Number(range.value);paint();};
        row.append(range);
      }
      rows.append(row);
    });
    paint();
  }
  function apply(split){
    const insert=split||data.layout==='single'||data.photos.length<2
      ? data.photos.map(({src,alt,cover})=>({type:'image',attrs:{src,alt,cover:Boolean(cover),alignment:'inline'}}))
      : [{type:'collage',attrs:data}];
    if(data.photos.some(t=>t.cover)) clearCovers(editor);
    const chain=editor.chain().focus();
    if(existing)chain.deleteRange({from:pos,to:pos+1});
    if(insert.length)chain.insertContentAt(pos,insert);
    chain.run();
    d.close();
  }
  const actions=el('div','','edit-shelf');
  actions.append(button(existing?'콜라주 해제':'개별 삽입',()=>apply(true)),button('적용',()=>apply(false)));
  d.append(options,preview,el('p','사진을 끌어 순서를 바꾸고 두 슬라이더로 좌우·상하 위치를 조절하세요.'),rows,actions);
  refresh();
  d.showModal();
}
export function clearCovers(editor){
  editor.commands.command(({tr})=>{
    tr.doc.descendants((node,pos)=>{
      if(node.type.name==='image' && node.attrs.cover)tr.setNodeMarkup(pos,undefined,{...node.attrs,cover:false});
      if(node.type.name==='collage' && node.attrs.photos.some(p=>p.cover)) {
        tr.setNodeMarkup(pos,undefined,{...node.attrs,photos:node.attrs.photos.map(p=>({...p,cover:false}))});
      }
    });
    return true;
  });
}
