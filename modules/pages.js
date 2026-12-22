import {el,anchor,button,modal} from './dom.js';
import {published,ordered,boards,href,searchScore} from './posts.js?v=1222b';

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
  ['정관','charter.html','조합원 출자 총회 이사회 회계'],
  ['조합원 가입','member.html','가입 신청'],['교육·협업 문의','contact.html','교육문의 강의 교육신청 협업문의'],
  ['후원 안내','support.html','후원금'],['개인정보처리방침','privacy.html','개인정보'],['이용약관','terms.html','약관']
];
// Search and the related-post list often open together. Share one request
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
let relatedRevision=0;
async function details(){
  const ticket=++relatedRevision;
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
  const bar=el('div','','share');
  const url=document.querySelector('link[rel=canonical]')?.href || location.href;
  const title=entry.querySelector('h1').textContent;
  async function copy(){
    try{await navigator.clipboard.writeText(url);note.textContent='주소를 복사했습니다.';}
    catch{prompt('주소를 복사해 주세요.',url);}
  }
  const note=el('span');
  const share=()=>navigator.share ? navigator.share({title,url}).catch(e=>{if(e.name!=='AbortError')copy();}):copy();
  bar.append(button('주소 복사',copy),button('공유',share),
    button('카카오톡',async()=>{
      if(navigator.share) return share();
      await copy();
      note.textContent='복사한 주소를 카카오톡 대화창에 붙여넣어 주세요.';
    }),button('페이스북',()=>window.open('https://www.facebook.com/sharer/sharer.php?u='+encodeURIComponent(url),'_blank','noopener,noreferrer')),
    button('인쇄',()=>window.print()),note);
  box.append(bar);
  body.after(box);
  try{
    const posts=await allPosts();
    const p=posts.find(v=>v.id===id);
    if(!p||ticket!==relatedRevision)return;
    const list=ordered(posts,p.kind);
    const index=list.indexOf(p);
    const used=new Set([id]);
    function add(label,item){
      if(!item)return;
      used.add(item.id);
      box.append(anchor(label+'　'+item.title,href(item.id)));
    }
    add('이전 글',list[index+1]);
    add('다음 글',list[index-1]);
    for(const q of list.filter(q=>!used.has(q.id)&&q.topic===p.topic).slice(0,3))add('관련 글',q);
  }catch{ /* A failure in related posts must never hide the article. */ }
}
window.addEventListener('preview-posts-updated',()=>{if(entry)void details();});
server.ready.then(() => {
  if (entry && !entry.querySelector('.post-extras')) void details();
});
