import {el,button} from './dom.js';

// The two hidden fields travel with the existing per-account and local draft format.
// Preserve blank lines so a name never shifts to the next link.
export function setupAttachments(form, existing) {
  const {attachmentLinks:links,attachmentNames:names}=form.elements;
  const rows=form.querySelector('[data-attachments]');
  function sync() {
    links.value=[...rows.querySelectorAll('[data-url]')].map(i=>i.value).join('\n');
    names.value=[...rows.querySelectorAll('[data-name]')].map(i=>i.value).join('\n');
  }
  function add(name='',url='') {
    const row=el('div','','attachment-row');
    function field(label,key,value){
      const control=el('input');
      control.type=key==='url'?'url':'text';
      control.dataset[key]='';
      control.value=value;
      control.placeholder=key==='url'?'https://':'예) 교육 신청서';
      const wrap=el('label',label);
      wrap.append(control);
      row.append(wrap);
      return control;
    }
    const title=field('첨부파일 이름','name',name);
    field('첨부파일 주소','url',url);
    row.append(button('삭제',()=>{
      row.remove();
      if(!rows.childElementCount)add();
      sync();
      links.dispatchEvent(new Event('input',{bubbles:true}));
    }));
    rows.append(row);
    return title;
  }
  function restore(useOriginalNames=false){
    rows.replaceChildren();
    const labels=names.value.split(/\r?\n/);
    links.value.split(/\r?\n/).forEach((url,i)=>{
      const label=useOriginalNames?existing.find(a=>a.url===url)?.name:labels[i];
      add(label,url);
    });
    sync();
  }
  form.querySelector('[data-add-attachment]').onclick=()=>add().focus();
  rows.addEventListener('input',sync);
  rows.addEventListener('change',sync);
  links.value=existing.map(a=>a.url).join('\n');
  names.value=existing.map(a=>a.name).join('\n');
  restore();
  return restore;
}

export function readAttachments(form,preview=false) {
  const entries=[];
  for(const row of form.querySelectorAll('.attachment-row')) {
    const name=row.querySelector('[data-name]').value.trim();
    const raw=row.querySelector('[data-url]').value.trim();
    if(!raw && !name)continue;
    let url;
    try{url=new URL(raw);}catch{}
    if(!url || url.protocol!=='https:' || url.username || url.password) {
      if(preview)continue;
      throw Error('첨부파일 ‘'+(name||raw)+'’의 공개 HTTPS 주소를 확인해 주세요.');
    }
    if(entries.some(a=>a.url===url.href)) {
      if(preview)continue;
      throw Error('같은 첨부파일 주소가 두 번 들어갔습니다. 한 줄만 남겨 주세요.');
    }
    entries.push({url:url.href,name:name||'첨부파일 '+(entries.length+1)});
  }
  return entries;
}
