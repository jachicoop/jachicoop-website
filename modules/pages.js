import {el,anchor,button,modal} from './dom.js';
import {published,ordered,boards,href,searchScore,pageOf} from './posts.js?v=1222b';

const server=window.jachicoopServer;
const entry=document.querySelector('[data-local-post]');
const id=entry?.dataset.seedPost||new URLSearchParams(location.search).get('id');

const pages=[
  ['길잡이 소개','origin.html','자치교육 은하수학교 부서별 사업 연혁 창립 비전'],
  ['조직도','organization.html','총회 이사회 감사 사무본부'],
  ['행정관리국','organization.html#administration','조합원 출자금 회계 예산 결산 정산'],
  ['대외전략국','organization.html#external-relations','홍보 대외협력 마을공동체 SNS'],
  ['연구개발국','organization.html#research','조사 교구 자료집 출판 청소년저자'],
  ['교육사업국','organization.html#education','학생자치 연수 구슬 회복적 서클 청솔의집 자치카드 진로 자기탐구 결마루미래학교'],
  ['사회혁신국','organization.html#social-innovation','정책예산학교 공약 포럼 공론장'],
  ...Object.values(boards).map(board=>[board.title,board.href,board===boards.publication?'책 도서 발간물':'']),
  ['길잡이 상점','shop.html','판매 구매 교육자료 도서 교재 교구 쇼핑몰'],
  ['정관','charter.html','조합원 출자 총회 이사회 회계'],
  ['조합원 가입','member.html','가입 신청'],['교육·협업 문의','contact.html','교육문의 강의 교육신청 협업문의'],
  ['후원 안내','support.html','후원금'],['개인정보처리방침','privacy.html','개인정보'],['이용약관','terms.html','약관']
];
// Search and the board list often open together. Share one request
// during that interval, and forget it when fresh server data arrives.
let listing;
window.addEventListener('jachicoop-content', () => { listing = null; });
async function allPosts() {
  await server.ready;
  if (!entry && server.contentStatus !== 'idle') {
    if (server.contentStatus !== 'ready') throw Error('게시글을 불러오지 못했습니다.');
    return published(server.content.posts);
  }
  if (!listing) {
    listing = server.request('/api/content')
      .then(data => published(data.posts))
      .finally(() => { listing = null; });
  }
  return listing;
}
function setupSearch(trigger) {
  const header=trigger.closest('.header-inner');
  const nav=header.querySelector('#primary-nav');
  const mobile=matchMedia('(max-width: 900px)');
  const field=el('div','','site-search');
  field.setAttribute('role','search');
  field.id='site-search';
  const input=el('input');
  input.type='search';
  input.autocomplete='off';
  input.placeholder='메뉴, 게시글, 태그 검색';
  input.setAttribute('aria-label','통합검색어');
  const results=el('div','','search-results');
  const status=el('span','','sr-only');
  status.setAttribute('role','status');
  field.append(input,status,results);
  trigger.before(field);
  trigger.setAttribute('aria-controls',field.id);
  let open=false, posts, failed=false, request=0;

  function syncHeader() {
    header.classList.toggle('searching',open);
    nav.inert=open;
    field.inert=!open;
    for(const el of header.querySelectorAll('.brand,.menu-toggle,.header-action')) {
      el.inert=open && mobile.matches;
    }
    trigger.setAttribute('aria-expanded',String(open));
    trigger.title=open?'검색 닫기':'통합검색';
    trigger.setAttribute('aria-label',trigger.title);
  }
  function close(restore=false) {
    if(!open)return;
    open=false;
    request++;
    if(restore)trigger.focus({preventScroll:true});
    syncHeader();
    input.value='';
    results.replaceChildren();
    status.textContent='';
  }
  function run(){
    results.replaceChildren();
    status.textContent='';
    const query=input.value.trim().normalize();
    if (!query) return;
    const found=[];
    for(const [title,path,keywords] of pages) {
      const tags=keywords.split(' ');
      // A one-letter query such as 책 must not match the last syllable of 정책.
      const aliases=query.length===1 ? tags.filter(tag=>tag.startsWith(query)) : tags;
      const score=searchScore({title,paragraphs:aliases},query);
      if(score) found.push({score,title,path,group:path.includes('#')?'사무본부':'메뉴'});
    }
    for(const post of posts||[]) {
      const score=searchScore(post,query);
      if(score) found.push({score,title:post.title,path:href(post.id),group:boards[post.kind].title});
    }
    // Stable sorting keeps the original public post order for equal matches.
    found.sort((a,b)=>b.score-a.score);
    for(const {group,title,path} of found) {
      const link=anchor('',path);
      link.append(el('small',group),el('span',title));
      results.append(link);
    }
    const count=results.childElementCount;
    const note=failed?'게시글을 불러오지 못했습니다.':!posts?'검색 중입니다.':!count?'검색 결과가 없습니다.':'';
    if(note) results.append(el('p',note));
    status.textContent=note||'검색 결과 '+count+'건';
    results.scrollTop=0;
  }
  async function load() {
    const ticket=++request;
    posts=null;
    failed=false;
    try {
      const data=await allPosts();
      if(ticket!==request)return;
      posts=ordered(data);
    } catch {
      if(ticket!==request)return;
      failed=true;
    }
    run();
  }
  trigger.addEventListener('click',()=>{
    if(open)return close(true);
    open=true;
    syncHeader();
    input.focus({preventScroll:true});
    void load();
  });
  input.addEventListener('input',run);
  field.addEventListener('keydown',e=>{
    if(e.isComposing)return;
    const links=[...results.querySelectorAll('a')];
    if(e.key==='Enter' && e.target===input) {
      e.preventDefault();
      links[0]?.click();
    } else if(e.key==='ArrowDown'||e.key==='ArrowUp') {
      e.preventDefault();
      const i=links.indexOf(e.target);
      if(e.key==='ArrowDown') (links[i+1]||input).focus();
      else (i<0?links.at(-1):links[i-1]||input)?.focus();
    }
  });
  results.addEventListener('click',e=>{if(e.target.closest('a'))close();});
  document.addEventListener('keydown',e=>{
    if(open && e.key==='Escape' && !e.isComposing){e.preventDefault();close(true);}
  });
  function outside(e){
    if(open && !field.contains(e.target) && !trigger.contains(e.target))close();
  }
  document.addEventListener('pointerdown',outside);
  document.addEventListener('focusin',outside);
  mobile.addEventListener('change',syncHeader);
  window.addEventListener('jachicoop-content',()=>{if(open)void load();});
  syncHeader();
}
const searchTrigger=document.querySelector('.find-open');
if(searchTrigger)setupSearch(searchTrigger);
document.querySelector('[data-print]')?.addEventListener('click',()=>window.print());

function gallery(image){
  const photos=[...entry.querySelectorAll('[data-entry-body] img')];
  let i=photos.indexOf(image);
  const d=modal('사진 보기','gallery');
  const photo=el('img');
  const caption=el('p');
  const controls=el('div','','share');
  const frame=el('div','','zoom-frame');
  frame.append(photo);
  function go(delta){
    i=(i+delta+photos.length)%photos.length;
    photo.src=photos[i].src;
    photo.alt=photos[i].alt;
    photo.classList.remove('large');
    caption.textContent=(i+1)+' / '+photos.length+'　'+photo.alt;
  }
  function zoom(){photo.classList.toggle('large');}
  photo.onclick=zoom;
  let x;
  photo.ontouchstart=e=>{x=e.touches[0].clientX;};
  photo.ontouchend=e=>{
    const dx=e.changedTouches[0].clientX-x;
    if(Math.abs(dx)>55&&!photo.classList.contains('large'))go(dx>0?-1:1);
  };
  d.onkeydown=e=>{
    if(['ArrowLeft','ArrowRight'].includes(e.key))go(e.key==='ArrowLeft'?-1:1);
  };
  controls.append(button('이전',()=>go(-1)),button('확대 / 축소',zoom),button('다음',()=>go(1)));
  d.append(frame,caption,controls);
  go(0);
  d.showModal();
}
function copyLink() {
  const area=el('div','','entry-copy');
  const label=el('span','링크 복사');
  const feedback=el('span','','sr-only');
  feedback.setAttribute('role','status');
  const url=document.querySelector('link[rel=canonical]')?.href || new URL(href(id),location.protocol==='file:'?'https://www.jachicoop.com/':location.href).href;
  let reset;
  const control=button('',async()=>{
    clearTimeout(reset);
    try {
      await navigator.clipboard.writeText(url);
      control.classList.add('copied');
      feedback.textContent=label.textContent='복사 완료';
      reset=setTimeout(()=>{
        label.textContent='링크 복사';
        feedback.textContent='';
        control.classList.remove('copied');
      },2000);
    } catch {
      const field=el('input');
      field.readOnly=true;
      field.value=url;
      field.setAttribute('aria-label','복사할 게시글 주소');
      area.replaceChildren(field,el('small','선택한 주소를 직접 복사해 주세요.'));
      field.focus({preventScroll:true});
      field.select();
    }
  });
  control.append(label);
  area.append(control,feedback);
  return area;
}

function boardList(list,current) {
  const board=boards[current.kind];
  const section=el('section','','entry-list');
  const top=el('div','','entry-list-head');
  top.append(el('h2',board.title+' 게시글'),anchor('전체보기 →',board.href));
  const rows=el('div','','entry-rows');
  const pager=el('nav','','entry-pages');
  pager.setAttribute('aria-label','게시글 목록 페이지');
  const message=el('span','','sr-only');
  message.setAttribute('role','status');
  section.append(top,rows,pager,message);
  const size=5;
  let page;
  function draw(requested) {
    const view=pageOf(list,size,requested);
    if(view.page===page)return;
    const previous=page;
    const focused=pager.contains(document.activeElement) && document.activeElement.dataset.key;
    page=view.page;
    rows.replaceChildren(...view.items.map(post=>{
      const row=anchor('',href(post.id));
      if(post.id===current.id){
        row.setAttribute('aria-current','page');
        row.append(el('small','현재 글'));
      }
      const date=el('time',post.date.replaceAll('-','.'));
      date.dateTime=post.date;
      row.append(el('span',post.title),date);
      return row;
    }));
    pager.hidden=view.pages===1;
    if(pager.hidden)return;
    // Reserve all five slots so the navigation stays put on a short last page.
    rows.classList.add('paged');
    if(previous && !matchMedia('(prefers-reduced-motion:reduce)').matches)
      rows.animate([{opacity:.25,transform:'translateX('+(previous<page?8:-8)+'px)'},{opacity:1,transform:'none'}],{duration:190,easing:'ease-out'});
    pager.replaceChildren();
    function add(label,to,key,description) {
      const item=button(String(label),()=>draw(to));
      item.dataset.key=key;
      item.setAttribute('aria-label',description);
      item.disabled=to<1 || to>view.pages;
      if(to===page)item.setAttribute('aria-current','page');
      pager.append(item);
    }
    add('‹',page-1,'prev','이전 페이지');
    const start=Math.max(1,Math.min(page-2,view.pages-4));
    for(let i=start;i<=Math.min(start+4,view.pages);i++)add(i,i,i,i+'페이지');
    add('›',page+1,'next','다음 페이지');
    if(focused){
      const next=[...pager.children].find(b=>b.dataset.key===focused&&!b.disabled);
      (next||pager.querySelector('[aria-current]')).focus({preventScroll:true});
    }
    message.textContent='전체 '+view.pages+'페이지 중 '+page+'페이지';
  }
  let start;
  rows.addEventListener('touchstart',e=>{start=e.touches.length===1?e.touches[0]:null;},{passive:true});
  rows.addEventListener('touchend',e=>{
    if(!start)return;
    const end=e.changedTouches[0], dx=end.clientX-start.clientX;
    if(Math.abs(dx)>55 && Math.abs(dx)>Math.abs(end.clientY-start.clientY)*1.6)draw(page-Math.sign(dx));
    start=null;
  },{passive:true});
  draw(1+Math.floor(list.indexOf(current)/size));
  return section;
}

let listRevision=0;
async function details(){
  const ticket=++listRevision;
  entry.querySelector('.post-extras')?.remove();
  const body=entry.querySelector('[data-entry-body]');
  if(!body || !id || body.querySelector('[data-entry-empty]') || server.content.posts.some(p=>p.id===id&&p.deleted)) return;
  for(const img of body.querySelectorAll('img')) {
    if (img.closest('a')) continue;
    img.tabIndex=0;
    img.setAttribute('role','button');
    img.onclick=()=>gallery(img);
    img.onkeydown=e=>{if(e.key==='Enter')gallery(img);};
  }
  const box=el('section','','post-extras');
  box.append(copyLink());
  body.after(box);
  try{
    const posts=await allPosts();
    const p=posts.find(v=>v.id===id);
    if(!p||ticket!==listRevision)return;
    const group=p.kind==='publication'?'2':'1';
    for(const b of document.querySelectorAll('[data-menu-column]'))b.classList.toggle('is-current',b.dataset.menuColumn===group);
    box.append(boardList(ordered(posts,p.kind),p));
  }catch{
    if(ticket===listRevision){
      const link=entry.querySelector('[data-entry-board]');
      if(link)box.append(anchor('게시판에서 다른 글 보기 →',link.href));
    }
  }
}
window.addEventListener('preview-posts-updated',()=>{if(entry)void details();});
server.ready.then(() => {
  if (entry && !entry.querySelector('.post-extras')) void details();
});
