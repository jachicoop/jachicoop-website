import {matches,ordered,pageOf} from './posts.js?v=1222b';

export function boardView(grid,cardFor) {
  const form=document.querySelector('[data-board-filters]');
  const f=form.elements;
  const kind=grid.dataset.localBoard;
  const count=document.querySelector('[data-board-count]');
  const empty=document.querySelector('[data-board-empty]');
  const nav=document.createElement('nav');
  nav.className='paging';
  nav.setAttribute('aria-label','게시판 페이지');
  grid.after(nav);
  const more=form.querySelector('#more-search');
  const expand=form.querySelector('[data-expand]');
  const key='board-size-'+kind;
  const previous=history.state?.board || {};
  let page=previous.page||1;
  let posts=[];
  let size='15';
  try { size=localStorage.getItem(key)||size; } catch {}
  f.size.value=['0','15','30','45'].includes(size) ? size:'15';
  for (const k of ['query','from','to']) f[k].value=previous[k]||'';
  if (f.openOnly) f.openOnly.checked=Boolean(previous.openOnly);
  more.hidden=!previous.expanded;

  function button(label,n,disabled=false,current=false) {
    const b=document.createElement('button');
    b.textContent=label;
    b.disabled=disabled;
    if (current) b.setAttribute('aria-current','page');
    b.onclick=()=>{
      page=n;
      draw();
      form.scrollIntoView({block:'start'});
    };
    nav.append(b);
  }

  function draw() {
    const filters=Object.fromEntries(new FormData(form));
    const active=Boolean(filters.topic||filters.from||filters.to);
    expand.textContent='상세검색'+(active?' •':'')+(more.hidden?' ▾':' ▴');
    expand.setAttribute('aria-expanded',String(!more.hidden));
    const list=posts.filter(p=>matches(p,filters));
    const view=pageOf(list,Number(filters.size),page);
    page=view.page;
    history.replaceState({...history.state,board:{...filters,page,expanded:!more.hidden}},'');
    grid.replaceChildren(...view.items.map(cardFor));
    count.textContent=filters.to && filters.from>filters.to ? '종료일을 확인해 주세요.' : '게시글 '+list.length+'건';
    empty.hidden=list.length!==0;
    empty.textContent=posts.length ? '검색 결과가 없습니다.' : '등록된 게시글이 없습니다.';
    nav.replaceChildren();
    nav.hidden=view.pages<=1;
    if (!nav.hidden) {
      button('처음',1,page===1);
      button('이전',page-1,page===1);
      const first=Math.max(1,Math.min(page-2,view.pages-4));
      for(let i=first;i<=Math.min(first+4,view.pages);i++) button(i,i,false,i===page);
      button('다음',page+1,page===view.pages);
      button('끝',view.pages,page===view.pages);
    }
  }
  let timer;
  form.onsubmit=e=>{ e.preventDefault(); clearTimeout(timer); page=1; draw(); };
  expand.onclick=()=>{ more.hidden=!more.hidden; draw(); };
  form.onreset=e=>{
    e.preventDefault();
    clearTimeout(timer);
    for(const k of ['query','from','to','topic']) f[k].value='';
    if (f.openOnly) f.openOnly.checked=false;
    page=1;
    draw();
  };
  form.oninput=()=>{
    clearTimeout(timer);
    page=1;
    timer=setTimeout(draw,120);
  };
  form.onchange=event=>{
    // The query is filtered on input. Redrawing again on blur removes the
    // link between pointerdown and click when a reader selects a result.
    if (event.target === f.query) return;
    if (event.target === f.size) {
      try { localStorage.setItem(key,f.size.value); } catch {}
    }
    clearTimeout(timer);
    page=1;
    draw();
  };
  let first=true;
  return entries=>{
    posts=ordered(entries,kind);
    const topic=first ? previous.topic : f.topic.value;
    first=false;
    const options=[...new Set(posts.map(p=>p.topic))].sort((a,b)=>a.localeCompare(b,'ko'));
    f.topic.replaceChildren(new Option('전체 태그',''),...options.map(t=>new Option(t,t)));
    if (options.includes(topic)) f.topic.value=topic;
    draw();
  };
}
