import {published,todayInKorea} from './posts.js';
import {imagesOf} from '../post-body.mjs';

// Download public content only. Never put credentials, drafts or trash in an export.
export async function backup(server,note){
  if(!server.isAdmin)return;
  note.textContent='백업할 글을 확인하고 있습니다.';
  await import('../vendor/jszip.min.js');
  const zip=new window.JSZip();
  const data=await server.request('/api/content');
  const posts=published(data.posts);
  const urls=new Set();
  function add(url){
    if(typeof url==='string' && /^(https:\/\/|data:image\/|[\w-]+\.(jpg|png|webp)$)/i.test(url))urls.add(url);
  }
  for(const p of posts){
    add(p.image);
    for(const image of imagesOf(p.bodyDocument))add(image.src);
    for(const image of p.bodyPhotos||[])add(image.url);
    const block=document.createElement('template');
    block.innerHTML=p.bodyHtml||'';
    for(const img of block.content.querySelectorAll('img')) add(img.getAttribute('src'));
  }
  for(const s of data.slides||[])add(s.imageOverride||s.image);
  const manifest=[];
  for(const url of urls){
    note.textContent='사진 저장 중 '+(manifest.length+1)+' / '+urls.size;
    try{
      const res=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(20000)});
      if(!res.ok)throw Error(String(res.status));
      const blob=await res.blob();
      if(!/^image\/(jpeg|png|webp|gif|avif)$/.test(blob.type))throw Error('이미지 형식 확인 필요');
      const file='images/'+(manifest.length+1)+'.'+blob.type.split('/')[1];
      zip.file(file,blob);
      manifest.push({url,file});
    } catch(e){manifest.push({url,error:e.message});}
  }
  zip.file('posts.json',JSON.stringify({createdAt:new Date(),posts,records:data.posts,slides:data.slides},null,2));
  zip.file('images.json',JSON.stringify(manifest,null,2));
  const a=document.createElement('a');
  a.href=URL.createObjectURL(await zip.generateAsync({type:'blob'}));
  a.download='giljabi-content-'+todayInKorea()+'.zip';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  note.textContent='공개 글 '+posts.length+'건 · 사진 '+manifest.filter(m=>m.file).length+'/'+urls.size+'장. 누락된 외부 사진은 images.json에서 확인하세요.';
}
