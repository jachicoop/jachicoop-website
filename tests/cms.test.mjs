import {test} from 'node:test';
import assert from 'node:assert/strict';
import {connectFirestore} from '../firestore-cms.js';

// This checks client transaction ordering. Security rules need a separate emulator or project.
function fake(){
  const data=new Map();
  const snap=key=>({id:key.split('/').at(-1),data:()=>data.get(key)});
  const sdk={
    initializeApp(){},getFirestore:()=>'',initializeAuth:()=>({currentUser:{uid:'test'},authStateReady:async()=>{}}),
    doc:(...parts)=>parts.join('/'),collection:(...parts)=>parts.join('/'),
    where:(field,operator,value)=>({field,operator,value}),
    query:(prefix,where)=>({prefix,where}),
    getDocFromServer:snap, getDocsFromServer:source=>{
      const prefix=source.prefix??source;
      let docs=[...data.keys()].filter(k=>k.startsWith(prefix+'/')).map(snap);
      if(source.where){
        assert.deepEqual(source.where,{field:'data.visible',operator:'==',value:true});
        docs=docs.filter(d=>d.data().data.visible);
      }
      return {docs};
    },
    Timestamp:{fromMillis:value=>({toMillis:()=>value})},
    Bytes:{fromUint8Array:value=>({toUint8Array:()=>value})},
    async runTransaction(db,operation){
      const pending=[];
      const result=await operation({
        get:key=>{assert.equal(pending.length,0,'read after write');return snap(key);},
        set:(key,value)=>pending.push(()=>data.set(key,value)),delete:key=>pending.push(()=>data.delete(key)),
      });
      pending.forEach(fn=>fn());
      return result;
    },
  };
  return {sdk,data};
}
test('계정 임시 사진을 분할 보관하고, 등록 성공 시만 삭제',async()=>{
  const {data,sdk}=fake();
  const {request}=await connectFirestore({},sdk);
  const body={id:'a',time:1,doc:{type:'doc'},photos:[{src:'blob:x',file:new File([new Uint8Array(655000)],'photo.png',{type:'image/png'})}]};
  await request('/api/drafts',{method:'PUT',body});
  assert.equal(data.size,3);
  const loaded=await request('/api/drafts',{method:'LOAD',body:{id:'a'}});
  assert.equal(loaded.photos[0].file.size,655000);
  const save=expected=>request('/api/post',{method:'POST',body:{expected,post:{id:'local-1'},draftId:'a'}});
  await assert.rejects(save('outdated'));
  assert.equal(data.size,3);
  await save(null);
  assert.equal(data.size,1);
});
test('게시판 이동은 같은 글 한 건을 갱신하고 다른 사람이 먼저 저장한 변경은 덮어쓰지 않는다',async()=>{
  const {data,sdk}=fake();
  const {request}=await connectFirestore({},sdk);
  const old={id:'local-12',kind:'recruitment',recruitment:{place:'연습실'},title:'기존 제목'};
  const write=(post,expected)=>request('/api/post',{method:'POST',body:{post,expected}});
  await write(old,null);
  const key='/cmsPosts/'+old.id;
  const expected=data.get(key).revision;
  const moved={...old,kind:'notice'};
  await write(moved,expected);
  await assert.rejects(write({...old,title:'충돌'},expected),/다른 곳/);
  assert.equal(data.size,1);
  assert.deepEqual(data.get(key).data,moved);
});
test('휴지통 복구, 만료 처리 후 삭제 표시 유지',async()=>{
  const {data,sdk}=fake();
  const {request}=await connectFirestore({},sdk);
  const post={id:'book',title:'출간'};
  const remove=expected=>request('/api/post',{method:'DELETE',body:{id:'book',expected,original:post}});
  await remove(null);
  assert.deepEqual(data.get('/cmsPosts/book').data,{id:'book',deleted:true});
  const [item]=await request('/api/trash');
  await request('/api/trash',{method:'POST',body:item});
  assert.deepEqual(data.get('/cmsPosts/book').data,post);
  await remove(data.get('/cmsPosts/book').revision);
  data.get('/cmsTrash/book').expiresAt={toMillis:()=>0};
  assert.deepEqual(await request('/api/trash'),[]);
  assert.equal(data.size,1);
  assert.ok(data.get('/cmsPosts/book').data.deleted);
});

test('상품 공개 범위, 동시 수정과 외부 구매 링크를 확인한다',async()=>{
  const {data,sdk}=fake();
  data.set('/cmsAdmins/test',{enabled:true});
  const {request}=await connectFirestore({},sdk);
  const product={id:crypto.randomUUID(),title:'자료',description:'자료 소개',image:'https://ik.imagekit.io/test/cover.jpg',
    visible:false,position:1,url:'https://example.org/book'};
  const save=(item,expected=null)=>request('/api/products',{method:'PUT',body:{product:item,expected}});
  const read=()=>request('/api/products');
  for(const url of ['javascript:alert(1)','http://example.org','https://user@example.org/','/book'])
    await assert.rejects(save({...product,url}));
  const {revision}=await save(product);
  assert.equal((await read())[0]._revision,revision);
  await assert.rejects(save(product));
  data.set('/cmsAdmins/test',{enabled:false});
  assert.deepEqual(await read(),[]);
  await assert.rejects(save(product,revision));
  data.set('/cmsAdmins/test',{enabled:true});
  await save({...product,visible:true},revision);
  data.delete('/cmsAdmins/test');
  assert.equal((await read())[0].id,product.id);
});
