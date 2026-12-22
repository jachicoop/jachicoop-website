import {el,anchor,button,modal} from './dom.js';
import {published,ordered,boards,href,matches} from './posts.js';

const server=window.jachicoopServer;
const entry=document.querySelector('[data-local-post]');
const id=entry?.dataset.seedPost||new URLSearchParams(location.search).get('id');

const pages=[
  ['길잡이 소개','origin','부서별 사업 연혁 창립 비전'],
  ['조직도','organization','행정관리국 교육사업국 연구개발국 사회혁신국 대외전략국'],
  ['정관','charter','조합원 출자 총회 이사회 회계'],
  ['조합원 가입','member','가입 신청'],['교육·협업 문의','contact','강의 교육 신청'],
  ['후원 안내','support','후원금'],['개인정보처리방침','privacy','개인정보'],['이용약관','terms','약관']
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
function search(){
  const d=modal('통합검색');
  const input=el('input');
  input.type='search';
  input.placeholder='게시글 제목, 본문, 태그 또는 메뉴 이름';
  input.setAttribute('aria-label','통합검색어');
  const results=el('div','','results');
  d.append(input,results);
  d.showModal();
  input.focus();
  let posts,failed=false;
  function run(){
    results.replaceChildren();
    const query=input.value.trim().normalize();
    if (!query) return;
    const found=pages.filter(([title,,keywords])=>matches({title,paragraphs:[keywords]},{query}));
    for(const [title,path] of found) results.append(anchor(title,path+'.html'));
    if (!posts) return results.append(el('p',failed?'게시글 검색에 실패했습니다.':'검색 중입니다.'));
    for (const p of posts.filter(p=>matches(p,{query}))) {
      results.append(anchor(boards[p.kind].title+'　·　'+p.title,href(p.id)));
    }
    if (!results.children.length) results.append(el('p','검색 결과가 없습니다.'));
  }
  input.oninput=run;
  allPosts().then(data=>{posts=ordered(data);run();}).catch(()=>{failed=true;run();});
}
document.querySelector('.find-open')?.addEventListener('click',search);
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
