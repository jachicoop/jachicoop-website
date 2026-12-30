import {test} from 'node:test';
import assert from 'node:assert/strict';
import {published, ordered, statusOf, matches, searchScore, pageOf} from '../modules/posts.js';
import {renderPostBody, imagesOf, safeLink} from '../post-body.mjs';
import {GET} from '../api/post-seo.mjs';

const post={id:'local-1',kind:'activity',topic:'교육',date:'2026-05-23',publishedAt:'2026-11-25',title:'공약 포럼',paragraphs:['청소년 활동']};
const second={...post,id:'local-2',date:'2026-10-01',publishedAt:'2026-10-03'};
test('소식 게시판은 입력한 날짜가 최신인 순으로, 같은 날은 등록이 늦은 순으로 표시한다',()=>{
  for (const kind of ['notice','recruitment','activity']) {
    const older={...post,kind};
    const newer={...second,kind};
    const sameDay={...newer,id:'local-3',publishedAt:'2026-10-04'};
    const list=[older,newer,sameDay];
    assert.deepEqual(ordered(list,kind),[sameDay,newer,older],kind);
    const fixed={...older,pinned:true,pinEnd:'2026-11-25'};
    assert.equal(ordered([newer,fixed],kind,false,'2026-11-25')[0],fixed);
    assert.equal(ordered([newer,fixed],kind,false,'2026-11-26')[0],newer);
  }
});
test('책과 발간물, 통합 목록과 홈 공지·행사 신청은 등록순을 유지한다',()=>{
  for (const kind of ['publication','notice','recruitment']) {
    const list=[{...post,kind},{...second,kind}];
    assert.equal(ordered(list,kind,true,'2026-05-01')[0],list[0]);
    assert.equal(ordered(list,null)[0],list[0]);
    if (kind==='publication') assert.equal(ordered(list,kind)[0],list[0]);
  }
});
test('홈 활동 기록은 고정 여부와 관계없이 활동일순으로 표시한다',()=>{
  const pinned={...post,pinned:true,pinEnd:'2026-11-25'};
  const list=[second,pinned];
  assert.equal(ordered(list,'activity',true,'2026-11-25')[0],second);
  assert.equal(ordered([{...post,feature:false}],'activity',true).length,0);
});
test('필터링, 페이지 경계와 무제한',()=>{
  assert.ok(matches(post,{query:'포럼 활동',topic:'교육',from:post.date,to:post.date}));
  assert.ok(!matches(post,{topic:'도서'}));
  const list=Array.from({length:47},(_,i)=>i);
  for(const size of [15,30,45]){
    const v=pageOf(list,size,100);
    assert.equal(v.items.length,47%size);
    assert.equal(v.page,Math.ceil(47/size));
  }
  assert.equal(pageOf(list,0,2).items.length,47);
});
test('신청 첫날과 마감일 포함',()=>{
  const recruitment={date:'2026-03-04',recruitment:{opens:'2026-03-02',deadline:'2026-03-02'}};
  assert.deepEqual([1,2,3,4,5].map(i=>statusOf(recruitment,'2026-03-0'+i)),
    ['모집 예정','모집 중','모집 마감','모집 마감','행사 종료']);
});
test('기본 게시글도 삭제 표시가 있으면 노출되지 않는다',()=>{
  assert.deepEqual(published([{id:post.id,deleted:true}],[post]),[]);
});
test('사진, 콜라주, 링크의 공개 HTML과 로컬 미리보기 분리',()=>{
  const doc={type:'doc',content:[{type:'paragraph',attrs:{textAlign:'justify'},content:[
    {type:'text',text:'<안전>',marks:[{type:'link',attrs:{href:'https://example.org/?a=b&c=1'}}]},
    {type:'collage',attrs:{layout:'mix',photos:[{src:'https://ik.imagekit.io/test/a.jpg',cover:true},{src:'blob:sample'}]}},
  ]}]};
  assert.equal(imagesOf(doc).length,2);
  const html=renderPostBody(doc);
  assert.match(html,/collage mix/);
  assert.match(html,/text-align: justify/);
  assert.match(html,/noopener/);
  assert.match(html,/&lt;안전&gt;/);
  assert.doesNotMatch(html,/blob:/);
  assert.match(renderPostBody(doc,new Map([['blob:sample',true]])),/blob:sample/);
  assert.equal(safeLink('javascript:void(0)'),'');
});
function wrap(v){
  if(Array.isArray(v))return {arrayValue:{values:v.map(wrap)}};
  if(typeof v==='object')return {mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,val])=>[k,wrap(val)]))}};
  return typeof v==='boolean'?{booleanValue:v}:{stringValue:v};
}
const request=path=>GET(new Request('https://www.jachicoop.com/'+path));
test('공개 글 SEO, 삭제 응답, 정관과 사이트맵, 일시 장애',async t=>{
  const doc=p=>({name:'cmsPosts/'+p.id,fields:{data:wrap(p)}});
  const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json(doc(post)));
  const result=await request('entry.html?id=local-1');
  assert.equal(result.status,200);
  const html=await result.text();
  assert.match(html,/공약 포럼/);
  assert.doesNotMatch(html,/noindex/);
  const gone={id:'book',deleted:true};
  fetch.mock.mockImplementation(async()=>Response.json(doc(gone)));
  assert.equal((await request('post-book.html')).status,404);
  fetch.mock.mockImplementation(async()=>Response.json({documents:[doc(gone),doc(post)]}));
  const map=await (await request('sitemap.xml')).text();
  assert.match(map,/charter.html/);
  assert.match(map,/local-1/);
  assert.doesNotMatch(map,/post-book.html|admin-posts|cmsTrash/);
  t.mock.method(console,'error',()=>{});
  fetch.mock.mockImplementation(async()=>new Response('',{status:403}));
  assert.equal((await request('entry.html?id=local-1')).status,503);
});

test('붙여 쓴 검색어와 메뉴 이름을 찾고 단어 경계는 보존한다',()=>{
  const guide={...post,title:'조합원 가입'};
  assert.equal(searchScore(guide,'조합원가입'),searchScore(guide,'조합원 가입'));
  assert.ok(matches(guide,{query:'조합원가입'}));
  assert.ok(matches({...post,title:'교육·협업 문의'},{query:'교육협업문의'}));
  assert.ok(!matches(post,{query:'포럼교육'}));
  assert.ok(searchScore({...post,title:'책과 발간물'},'책')>searchScore({...post,title:'정책 제안'},'책'));
  assert.ok(!matches(post,{query:'교육',topic:'소식'}));
});
