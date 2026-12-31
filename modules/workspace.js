import {draftsFor} from './drafts.js';
import {el,button,modal,anchor} from './dom.js';
import {boards,published,ordered,pinned,todayInKorea} from './posts.js';
import {readAttachments} from './attachments.js';

function showPreview(form,body,original,drawContent){
  const f=form.elements;
  const preview=body.preview();
  const d=modal('게시글 미리보기','preview');
  const view=el('article','','post-body');
  const tools=el('div','','edit-shelf');
  tools.append(button('PC',()=>view.classList.remove('narrow')),button('모바일',()=>view.classList.add('narrow')));
  view.append(el('small',[boards[f.kind.value].title,f.topic.value,f.date.value].filter(Boolean).join(' · ')),
    el('h1',f.title.value||'제목 없음'),el('p',f.summary.value));
  const values=Object.fromEntries(new FormData(form));
  drawContent(view,{
    ...original,kind:f.kind.value,date:f.date.value,title:f.title.value,
    coverFromBody:original?.coverFromBody || preview.includes('<img'),
    paragraphs:[],bodyHtml:'',attachments:readAttachments(form,true),
    recruitment:{...values,closed:f.closed.checked},
    publication:{...original?.publication,...values},
  },preview);
  // A preview must never submit an application or take the author out of the editor.
  for(const link of view.querySelectorAll('a')){
    link.removeAttribute('href');
    link.setAttribute('aria-disabled','true');
    link.title='미리보기에서는 링크가 열리지 않습니다.';
  }
  d.append(tools,view);
  d.showModal();
}

function setupPatterns(form,body,uid){
  const select=form.querySelector('[data-pattern]');
  const defaults={
    '활동 기록':['행사 개요','','추진 배경','','주요 내용','','활동 사진','','향후 계획','','관련 자료',''],
    '행사 모집':['행사명','','일시와 장소','','모집 대상','','신청 방법','','문의',''],
    '발간 안내':['발간물 소개','','목차','','저자 소개','','열람 방법',''],
  };
  const key='forms-'+uid;
  let own={};
  try {own=JSON.parse(localStorage.getItem(key))||{};}catch{}
  function refresh(){
    select.replaceChildren(new Option('작성 양식',''));
    for(const name of Object.keys({...defaults,...own}))select.add(new Option(name,name));
  }
  refresh();
  const add=button('양식 넣기',()=>{
    const lines={...defaults,...own}[select.value];
    if(!Array.isArray(lines))return alert('먼저 작성 양식을 선택해 주세요.');
    if(!body.isEmpty() && !confirm('작성한 본문을 그대로 두고 맨 아래에 ‘'+select.value+'’ 양식을 추가할까요?'))return;
    body.insertText(lines);
  });
  select.after(add);
  function save(){
    try {localStorage.setItem(key,JSON.stringify(own));refresh();}
    catch{alert('이 기기에 양식을 저장할 수 없습니다.');}
  }
  form.querySelector('[data-pattern-add]').onclick=()=>{
    const name=prompt('이 기기에 저장할 양식 이름을 입력하세요. 사진과 서식을 제외한 본문 글자만 저장합니다.')?.trim();
    if(!name||Object.hasOwn(defaults,name)||name==='__proto__')return;
    if(Object.hasOwn(own,name)&&!confirm('기존 양식을 덮어쓸까요?'))return;
    own[name]=form.querySelector('#editor-body').innerText.split('\n');
    save();
  };
  form.querySelector('[data-pattern-delete]').onclick=()=>{
    if(!Object.hasOwn(own,select.value))return alert('직접 만든 양식을 선택하세요.');
    if(confirm('선택한 양식을 삭제할까요?')){delete own[select.value];save();}
  };
}

function setupManager(server,workspace){
  const root=document.querySelector('#manager');
  const bar=el('div','','edit-shelf');
  const note=el('p');
  note.setAttribute('role','status');
  const posts=ordered(published(server.content.posts));
  function list(onlyPinned){
    const d=modal(onlyPinned?'고정 게시글':'전체 게시글');
    const day=todayInKorea();
    const rows=posts.filter(p=>!onlyPinned||pinned(p,day));
    for(const [k,b] of Object.entries(boards)){
      const group=rows.filter(p=>p.kind===k);
      d.append(el('h3',b.title+' · '+group.length+'건'));
      for(const p of group){
        const a=anchor((pinned(p,day)?'[고정] ':'')+p.title,'admin-posts.html?edit='+encodeURIComponent(p.id));
        a.className='manage-row';
        d.append(a);
      }
    }
    d.showModal();
  }
  async function trash(){
    const d=modal('휴지통 · 30일 보관');
    d.showModal();
    const msg=el('p','조회 중입니다.');
    d.append(msg);
    try{
      const items=await server.request('/api/trash');
      msg.textContent=items.length?'아래 날짜까지 복구할 수 있습니다.':'휴지통이 비어 있습니다.';
      for(const item of items){
        const row=el('div','','manage-row');
        async function change(method){
          const remove=method==='DELETE';
          if(!confirm(remove?'영구 삭제 후에는 복구할 수 없습니다. 삭제할까요?':'이 글을 다시 공개할까요?'))return;
          row.inert=true;
          try {
            await server.request('/api/trash',{method,body:item});
            if(!remove){await workspace.flush();location.reload();}
            row.remove();
          }catch(e){msg.textContent=e.message;row.inert=false;}
        }
        row.append(el('span',item.title+' · '+new Date(item.until).toLocaleString('ko-KR')),
          button('복구',()=>change('POST')),button('영구 삭제',()=>change('DELETE')));
        d.append(row);
      }
    }catch(e){msg.textContent=e.message;}
  }
  const backup=button('글·사진 백업',async()=>{
    backup.disabled=true;
    try {await (await import('./backup.js')).backup(server,note);}
    catch(e){note.textContent='백업 실패 · '+e.message;}
    finally{backup.disabled=false;}
  });
  bar.append(anchor('새 글','admin-posts.html'),button('전체 글 '+posts.length,()=>list(false)),
    button('고정 글',()=>list(true)),button('임시저장 목록',workspace.showList),button('휴지통',trash),backup);
  root.append(bar,note);
  // Sweep expired records on admin visits, including projects without a TTL policy.
  server.request('/api/trash').catch(()=>{note.textContent='휴지통 연결을 확인하세요. 최신 Firestore 규칙이 필요합니다.';});
}

export async function setupWorkspace(form,body,server,original,updateFields,drawContent) {
  form.querySelector('[data-preview]').onclick=()=>{
    try {showPreview(form,body,original,drawContent);}catch(e){alert(e.message);}
  };
  form.querySelector('[data-keys]').onclick=()=>{
    const d=modal('본문 단축키');
    for(const line of ['Mac에서는 Ctrl 대신 ⌘을 사용하세요.','Ctrl + B / I / U　굵게 · 기울임 · 밑줄',
      'Ctrl + Shift + X　취소선','Ctrl + K　링크','Ctrl + S　임시저장','Ctrl + Z / Y　취소 · 다시 실행',
      'Ctrl + Shift + L / E / R / J　왼쪽 · 가운데 · 오른쪽 · 양쪽 정렬',
      'Ctrl + A　전체 선택','Ctrl + Shift + V　서식 없이 붙여넣기','Ctrl + \\　서식 지우기','Shift + Enter　줄바꿈'])d.append(el('p',line));
    d.showModal();
  };
  setupPatterns(form,body,server.session.uid);
  const workspace=await draftsFor(form,body,server,original,updateFields);
  setupManager(server,workspace);
  return workspace;
}
