import {modal,button,el,anchor} from './dom.js';

// IndexedDB can preserve the original File objects. A blob: URL alone expires at navigation.
function openStore(uid){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('giljabi-work-'+uid,1);
    request.onupgradeneeded=()=>request.result.createObjectStore('drafts',{keyPath:'id'});
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>resolve(request.result);
  });
}

function local(db,action,arg){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('drafts',action==='getAll'?'readonly':'readwrite');
    const store=tx.objectStore('drafts');
    const request=store[action](arg);
    tx.oncomplete=()=>resolve(request.result);
    tx.onabort=()=>reject(tx.error);
  });
}
const date=ms=>new Date(ms).toLocaleString('ko-KR');
export async function draftsFor(form,body,server,original,updateFields){
  const uid=server.session.uid;
  const note=form.querySelector('[data-draft-status]');
  const db=await openStore(uid).catch(()=>null);
  const edit=original?.id||'';
  const query=new URLSearchParams(location.search);
  let key=crypto.randomUUID();
  let done=false,changed=false,timer,syncing=false,stale=false,version=0;
  const fields=[...form.elements].filter(e=>e.name&&e.type!=='file');
  const cloud=(method,body)=>server.request('/api/drafts',{method,body});
  const list=()=>db?local(db,'getAll'):Promise.resolve([]);
  let remoteUnavailable=false;
  async function entries(){
    remoteUnavailable = false;
    const remote=await cloud('GET').catch(()=>{remoteUnavailable=true;return [];});
    const all=new Map(remote.map(v=>[v.id,{...v,remote:true}]));
    for (const item of await list()) {
      if(!all.has(item.id)||item.time>=all.get(item.id).time)all.set(item.id,item);
    }
    return [...all.values()].sort((a,b)=>b.time-a.time);
  }
  function snapshot(){
    const values=Object.fromEntries(fields.map(e=>[e.name,e.type==='checkbox'?e.checked:e.value]));
    const doc=body.snapshot();
    const json=JSON.stringify(doc);
    const photos=[...body.drafts].filter(([src])=>json.includes(src)).map(([src,{file}])=>({src,file}));
    return {id:key,edit,values,doc,photos,time:Date.now(),revision:original?._revision||null};
  }
  async function flush(manual=false){
    clearTimeout(timer);
    if(done||!server.isAdmin||server.session.uid!==uid||(!changed&&!manual))return;
    // Prevent a concurrent submit while the manual save is still writing to IndexedDB.
    if (manual) syncing = true;
    const current=version;
    const record=snapshot();
    try{
      if(!db)throw Error('저장소 사용 불가');
      await local(db,'put',record);
      if(current===version)changed=false;
      note.textContent='이 기기에 저장됨 · '+date(record.time);
    }catch{
      note.textContent='기기 저장 실패. 저장 공간과 브라우저 설정을 확인하세요.';
    }
    if(manual){
      note.textContent+=' · 계정 저장 중';
      try{
        await cloud('PUT',record);
        if(version===current)changed=false;
        note.textContent='계정에 저장됨 · '+date(record.time);
      }catch(e){
        note.textContent=(changed?'임시저장 실패':'이 기기에만 저장됨')+' · '+e.message;
      }finally{syncing=false;}
    }
  }
  function dirty(){
    if(done)return;
    changed=true;
    version++;
    clearTimeout(timer);
    timer=setTimeout(()=>flush(),350);
  }
  async function discard(){
    done=true;
    changed=false;
    clearTimeout(timer);
    if(db)await local(db,'delete',key).catch(()=>alert('이 기기의 임시저장본을 수동 삭제해 주세요.'));
    // Account drafts are removed in the same transaction as publication.
  }
  async function restore(row){
    const item=row.remote?await cloud('LOAD',{id:row.id}):row;
    if(item.edit!==edit)throw Error('원본 게시글에서 불러와 주세요.');
    if(item.doc.type==='doc'&&!body.editor)throw Error('편집기를 불러오지 못했습니다. 연결 후 다시 시도해 주세요.');
    let doc=JSON.stringify(item.doc);
    for(const {src,file} of item.photos) {
      const next=URL.createObjectURL(file);
      body.drafts.set(next,{file});
      doc=doc.replaceAll(src,next);
    }
    const content=JSON.parse(doc);
    for(const e of fields){
      if(!Object.hasOwn(item.values,e.name))continue;
      if(e.type==='checkbox')e.checked=item.values[e.name];
      else e.value=item.values[e.name];
    }
    if(!form.elements.kind.value)form.elements.kind.value=original?.kind || 'activity';
    updateFields(item.values);
    key=item.id;
    if(content.type==='legacy'&&body.editor){
      const t=document.createElement('template');
      t.innerHTML=content.html;
      t.content.querySelectorAll('button,input').forEach(b=>b.remove());
      body.restore(t.innerHTML);
    }else body.restore(content);
    stale=item.revision!==(original?._revision||null);
    note.textContent=stale?'원본이 바뀌었습니다. 등록 전에 내용을 비교해 주세요.':'불러옴 · '+date(item.time);
    if(stale)form.elements.title.focus();
  }
  async function showList(){
    const d=modal('임시저장 목록');
    d.showModal();
    const rows=await entries();
    if(remoteUnavailable)d.append(el('p','계정 목록을 읽지 못해 이 기기의 글만 표시합니다.'));
    if(!rows.length)d.append(el('p','임시저장한 글이 없습니다.'));
    for(const row of rows){
      const line=el('div','','manage-row');
      const url=new URL('admin-posts.html',location.href);
      if(row.edit)url.searchParams.set('edit',row.edit);
      url.searchParams.set('draft',row.id);
      const link=anchor((row.values.title||'제목 없음')+' · '+date(row.time),url.href);
      link.onclick=async e=>{e.preventDefault();await flush();if(!changed)location.assign(url);};
      line.append(link,button('삭제',async()=>{
        if(!confirm('이 임시저장본을 삭제할까요?'))return;
        try{
          await cloud('DELETE',{id:row.id});
          if(db)await local(db,'delete',row.id);
          line.remove();
          if(key===row.id)key=crypto.randomUUID();
        }catch(e){alert(e.message);}
      }));
      d.append(line);
    }
  }
  function manual(){if(!syncing)void flush(true);}
  form.querySelector('[data-draft]').onclick=manual;
  form.addEventListener('keydown',e=>{
    if((e.ctrlKey||e.metaKey)&&e.code==='KeyS'){e.preventDefault();manual();}
  });
  form.addEventListener('input',dirty);
  form.addEventListener('change',dirty);
  body.editor?.on('update',dirty);
  window.addEventListener('pagehide',()=>void flush());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)void flush();});
  window.addEventListener('beforeunload',e=>{
    if(!done&&(changed||syncing)){void flush();e.preventDefault();e.returnValue='';}
  });
  const selected=query.get('draft');
  const rows=(await entries()).filter(d=>d.edit===edit);
  const latest=selected?rows.find(d=>d.id===selected):rows[0];
  if(latest && !changed){
    if (selected) {
      try { await restore(latest); }
      catch (error) { note.textContent = error.message; }
    }
    else {
      const d=modal('작성 중인 게시글이 있습니다.');
      d.append(el('p',(latest.values.title||'제목 없음')+' · '+date(latest.time)),
        button(edit?'원본 열기':'새로 작성',()=>d.close()),button('이어서 작성',async()=>{
          try{await restore(latest);d.close();}catch(e){alert(e.message);}
        }));
      d.showModal();
    }
  }
  if(!db)note.textContent='기기의 자동저장이 꺼져 있습니다. 임시저장 버튼을 사용하세요.';
  return {flush,discard,showList,get key(){return key;},canSave(){
    if(syncing){alert('계정 저장이 끝난 뒤 시도해 주세요.');return false;}
    return !stale||confirm('작성 도중 원본이 변경되었습니다. 불러온 내용으로 덮어쓸까요?');
  }};
}
