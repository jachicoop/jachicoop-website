import {el,anchor,button} from './dom.js';
import {purchaseUrl} from './product.js';
import {setPhotoSource} from '../post-body.mjs';

const server=window.jachicoopServer;
const status=document.querySelector('#shop-state');
const grid=document.querySelector('#products');
const add=document.querySelector('#add-product');
const dialog=document.querySelector('#product-dialog');
const form=document.querySelector('#edit-product');
const fields=form.elements;
const error=document.querySelector('#product-error');
const lock=form.querySelector('fieldset');
const photo=window.jachicoopImages.setup(form,server);
let editing, generation=0;

function edit(item=null){
  if(!server.isAdmin)return;
  editing=item;
  form.reset();
  photo.reset();
  error.textContent='';
  form.querySelector('h2').textContent=item?'상품 수정':'상품 등록';
  if(item){
    for(const name of ['title','description','url','position'])fields[name].value=item[name];
    fields.visible.checked=item.visible;
    form.querySelector('[data-photo-status]').textContent='새 사진을 선택하지 않으면 기존 이미지를 유지합니다.';
  }
  dialog.showModal();
  fields.title.focus();
}

function card(item){
  const article=el('article');
  const frame=el('div','','product-photo');
  const img=el('img');
  img.loading='lazy';
  img.alt='';
  setPhotoSource(img,item.image,'auto, (max-width: 580px) 100vw, (max-width: 960px) 50vw, 400px');
  frame.append(img);
  article.append(frame,el('h2',item.title),el('p',item.description));
  const link=anchor('구매하러 가기',purchaseUrl(item.url));
  link.setAttribute('aria-label',item.title+' 구매하러 가기 (새 창)');
  link.target='_blank';
  link.rel='noopener noreferrer';
  link.append(el('span','↗'));
  article.append(link);
  if(server.isAdmin){
    const controls=el('div','','manage-product');
    controls.append(el('small',(item.visible?'공개':'숨김')+' · 순서 '+item.position),button('상품 수정',()=>edit(item)));
    article.append(controls);
  }
  return article;
}

async function refresh(){
  const ticket=++generation;
  add.disabled=true;
  grid.replaceChildren();
  status.hidden=false;
  status.textContent='상품을 불러오고 있습니다.';
  if(!server.isAdmin && dialog.open)dialog.close();
  try{
    const items=await server.request('/api/products');
    if(ticket!==generation)return;
    const visible=items.filter(p=>(p.visible===true||server.isAdmin)&&purchaseUrl(p.url))
      .sort((a,b)=>a.position-b.position || a.title.localeCompare(b.title,'ko'));
    grid.replaceChildren(...visible.map(card));
    status.textContent=visible.length?'':'현재 판매 중인 상품이 없습니다.';
    if(!visible.length)status.append(anchor('책과 발간물 보기 →','publications-board.html'));
    status.hidden=visible.length>0;
    add.disabled=!server.isAdmin;
  }catch(e){
    if(ticket!==generation)return;
    status.textContent=server.isAdmin?e.message:'지금은 상품 목록을 불러올 수 없습니다.';
    status.append(button('다시 시도',refresh));
    if(!server.isAdmin)status.append(anchor('책과 발간물 보기 →','publications-board.html'));
  }
}

add.onclick=()=>edit();
form.querySelector('#cancel-product').onclick=()=>dialog.close();
dialog.oncancel=e=>{if(lock.disabled)e.preventDefault();};
dialog.onclose=()=>{photo.reset();form.reset();editing=null;};
form.onsubmit=async e=>{
  e.preventDefault();
  if(!server.isAdmin || lock.disabled)return;
  const url=purchaseUrl(fields.url.value);
  const title=fields.title.value.trim(),description=fields.description.value.trim();
  if(!title||!description){error.textContent='상품명과 보조 설명을 입력해 주세요.';return;}
  if(!url){error.textContent='https://로 시작하는 판매처 주소를 입력해 주세요.';return;}
  if(!photo.selected && !editing){error.textContent='상품 이미지를 선택해 주세요.';return;}
  const product={id:editing?.id??crypto.randomUUID(),title,description,url,
    position:fields.position.valueAsNumber,visible:fields.visible.checked};
  const expected=editing?._revision??null;
  lock.disabled=true;
  error.textContent='';
  try{
    product.image=photo.selected ? await photo.save() : editing.image;
    if(!dialog.open||!server.isAdmin)return;
    await server.request('/api/products',{method:'PUT',body:{product,expected}});
    dialog.close();
    await refresh();
  }catch(e){error.textContent=e.message;}
  finally{lock.disabled=false;}
};
server.ready.then(()=>{
  window.addEventListener('jachicoop-session',refresh);
  refresh();
});
