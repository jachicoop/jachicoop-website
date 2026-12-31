import {test} from 'node:test';
import assert from 'node:assert/strict';
import {published, ordered, statusOf, matches, searchScore, pageOf, recruitmentNotice} from '../modules/posts.js';
import {renderPostBody, imagesOf, safeLink, imageCandidates} from '../post-body.mjs';
import {GET} from '../api/post-seo.mjs';
import {manualSummary, postText, recruitmentDateError} from '../modules/post-fields.js';

const post={id:'local-1',kind:'activity',topic:'교육',date:'2026-05-23',publishedAt:'2026-11-25',title:'공약 포럼',paragraphs:['청소년 활동']};
const second={...post,id:'local-2',date:'2026-10-01',publishedAt:'2026-10-03'};
test('홈에서 모집 중인 행사, 일반 글, 그 밖의 행사 순으로 네 칸을 채운다',()=>{
  const day='2026-05-23';
  const open={...post,kind:'recruitment',publishedAt:'2026-05-01',recruitment:{opens:day,deadline:day}};
  const notice={...post,id:'notice',kind:'notice',publishedAt:'2026-05-10'};
  const ended={...open,id:'ended',date:'2026-05-22',publishedAt:'2026-05-22'};
  const closed={...open,id:'closed',recruitment:{closed:true},publishedAt:'2026-05-21'};
  const later={...open,id:'later',date:'2026-05-30',recruitment:{opens:'2026-05-25'},publishedAt:'2026-05-20'};
  const hidden={...open,id:'hidden',feature:false,publishedAt:day};
  const list=[later,hidden,ended,notice,closed,open];
  assert.deepEqual(ordered(list,null,true,day).slice(0,4),[open,notice,ended,closed]);
  assert.deepEqual(ordered(list,'recruitment',true,day),[open,ended,closed,later]);
  assert.equal(ordered(list,'recruitment',false,day)[0],later);
});
test('모집 중인 행사가 없어도 네 칸을 쓰고 메인에서 숨긴 글은 빈칸에 넣지 않는다',()=>{
  const day='2026-05-23';
  const events=[1,2,3,4].map(i=>({...post,kind:'recruitment',id:'event-'+i,
    date:'2026-05-10',publishedAt:'2026-05-0'+i}));
  const hidden={...events[0],id:'hidden',feature:false};
  assert.deepEqual(ordered([...events,hidden],null,true,day),[...events].reverse());
  assert.deepEqual(ordered([hidden,events[0]],null,true,day),[events[0]]);
  const newer={...post,id:'newer',kind:'notice',publishedAt:'2026-05-12'};
  assert.deepEqual(ordered([...events,newer],null,true,day).slice(0,4),[newer,events[3],events[2],events[1]]);
});
test('행사 날짜 누락과 잘못된 순서를 해당 칸에 알리고 같은 날을 허용한다',()=>{
  const day='2026-05-23', next='2026-05-24';
  assert.equal(recruitmentDateError({date:'',deadline:day})[0],'date');
  assert.equal(recruitmentDateError({date:day,deadline:''})[0],'deadline');
  assert.equal(recruitmentDateError({date:next,opens:next,deadline:day})[0],'opens');
  assert.equal(recruitmentDateError({date:day,deadline:next})[0],'deadline');
  assert.equal(recruitmentDateError({date:day,deadline:day,opens:day}),undefined);
  assert.equal(recruitmentDateError({date:day,deadline:day}),undefined);
});
test('자동 요약만 다시 계산하고 구형 글과 직접 쓴 요약은 유지한다',()=>{
  const body={paragraphs:['첫 문단','둘째 문단']};
  const old={...body,summary:'첫 문단'};
  const auto=postText(body,'  ');
  const changed={paragraphs:['수정한 문단']};
  assert.equal(postText(changed,manualSummary(auto)).summary,'수정한 문단');
  assert.equal(postText(changed,manualSummary(old)).summary,'첫 문단');
  assert.equal(manualSummary(postText(changed,'직접 쓴 요약')),'직접 쓴 요약');
  assert.equal(postText({paragraphs:['가'.repeat(150)]},'').summary,'가'.repeat(134)+'…');
});
test('사진만 있는 본문은 직접 입력한 요약 또는 설명을 검색용 문단에 남긴다',()=>{
  const image={src:'blob:poster',alt:'poster'};
  const drafts=new Map([[image.src,{file:{name:'poster.png'}}]]);
  const legacy={paragraphs:[],photos:[{image}]};
  const rich={paragraphs:[],bodyDocument:{type:'doc',content:[{type:'paragraph',content:[
    {type:'collage',attrs:{photos:[image]}}]}]}};
  assert.throws(()=>postText({paragraphs:[],photos:[]},'요약',drafts),/글이나 사진/);
  for(const body of [rich,legacy]){
    image.alt='poster';
    assert.throws(()=>postText(body,' ',drafts),/사진 설명/);
    image.alt='';
    assert.throws(()=>postText(body,' ',drafts),/사진 설명/);
    assert.deepEqual(postText(body,'안내',drafts).paragraphs,['안내']);
    image.alt='교육 일정 포스터';
    const result=postText(body,'',drafts);
    assert.deepEqual(result.paragraphs,[image.alt]);
    assert.equal(result.photoOnly,true);
    assert.equal(manualSummary(result),'');
  }
});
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
test('게시한 포스터를 다시 열고 요약을 지워도 파일명은 사진 설명으로 인정하지 않는다',()=>{
  const src='https://ik.imagekit.io/test/p.png';
  const body={paragraphs:[],photos:[{image:{src,alt:'poster'}}]};
  const old={filenameAltIndexes:[0],bodyPhotos:[{url:src,alt:'poster'}]};
  assert.throws(()=>postText(body,'',undefined,old),/사진 설명/);
  body.photos[0].image.alt='자치 캠프 포스터';
  assert.equal(postText(body,'',undefined,old).summary,'자치 캠프 포스터');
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
  if(typeof v==='boolean')return {booleanValue:v};
  if(typeof v==='number')return {integerValue:String(v)};
  if(Array.isArray(v))return {arrayValue:{values:v.map(wrap)}};
  if(typeof v==='object')return {mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,val])=>[k,wrap(val)]))}};
  return {stringValue:v};
}
const request=path=>GET(new Request('https://www.jachicoop.com/'+path));
test('모집일 경계와 검색 조건을 함께 적용하고 예정 행사에는 마감 안내를 붙이지 않는다',()=>{
  const event={...post,kind:'recruitment',recruitment:{opens:'2026-05-20',deadline:'2026-05-22'}};
  const filters={query:'포럼',topic:'교육',from:'2026-05-23',openOnly:'on'};
  for(const [day,open,ended] of [[19,false,false],[20,true,false],[22,true,false],[23,false,true],[24,false,true]]){
    const date='2026-05-'+day;
    assert.equal(matches(event,filters,date),open);
    assert.equal(recruitmentNotice(statusOf(event,date)),ended?'신청이 끝난 행사입니다.':'');
    assert.equal(matches(event,{...filters,openOnly:false},date),true);
  }
  assert.equal(matches(event,{...filters,query:'다른 검색어'},'2026-05-21'),false);
  assert.equal(matches({...event,recruitment:{closed:true}},filters,'2026-05-21'),false);
});
test('서버 행사 화면에서도 마감 안내와 신청 버튼을 구분한다',async t=>{
  const value={...post,date:'2099-12-31',kind:'recruitment'};
  t.mock.method(globalThis,'fetch',async()=>Response.json({fields:{data:wrap(value)}}));
  for(const [fields,open,done] of [[{},true,false],[{closed:true},false,true],[{opens:'2099-12-01'},false,false],[{deadline:'2000-01-01'},false,true]]){
    value.recruitment={...fields,applicationUrl:'https://example.test/apply'};
    const html=await (await request('entry.html?id=local-1')).text();
    assert.equal(html.includes('>신청하기</a>'),open);
    assert.equal(html.includes('신청이 끝난 행사입니다.'),done);
  }
});
test('목록·본문용 사진은 원본 주소와 저장 서식을 보존하고 변환 가능한 주소만 처리한다',()=>{
  const src='https://ik.imagekit.io/mock/photos/a.jpg?v=1&x=2';
  for(const other of ['logo.png','blob:local','https://example.test/a.jpg',src+'&ik-s=abc',src+'&tr=w-120',src.replace('photos/','tr:w-100/')]){
    assert.equal(imageCandidates(other),'');
  }
  const document={type:'doc',content:[{type:'paragraph',content:[
    {type:'image',attrs:{src}},{type:'collage',attrs:{photos:[{src},{src}]}}
  ]}]};
  const original=renderPostBody(document);
  const display=renderPostBody(document,undefined,{responsive:true});
  assert.equal(display.split(' srcset=').length-1,3);
  assert.equal(display.split('src="'+src.replace('&','&amp;')+'"').length-1,3);
  assert.ok(display.includes('/mock/tr:w-400/photos/a.jpg?v=1&amp;x=2 400w'));
  assert.doesNotMatch(original,/srcset|tr:w-/);
  assert.equal(renderPostBody(document),original);
});
test('없는 글과 삭제한 글은 한국어 홈 안내와 404를 반환하고 HEAD는 본문을 비운다',async t=>{
  const fake=t.mock.method(globalThis,'fetch',async()=>new Response('',{status:404}));
  for(const path of ['entry.html','entry.html?id=local-none','post-none.html','entry.html?id=not-valid']){
    const response=await request(path);
    assert.equal(response.status,404);
    assert.match(await response.text(),/페이지를 찾을 수 없습니다[\s\S]+href="\/">길잡이 홈으로/);
  }
  assert.equal((await request('post-discussion-recruitment.html')).status,200);
  fake.mock.mockImplementation(async()=>Response.json({fields:{data:wrap({id:'discussion-recruitment',deleted:true})}}));
  const deleted=await request('post-discussion-recruitment.html');
  assert.equal(deleted.status,404);
  assert.match(await deleted.text(),/길잡이 홈으로/);
  const head=await GET(new Request('https://example.test/entry.html?id=local-none',{method:'HEAD'}));
  assert.equal(head.status,404);
  assert.equal(head.body,null);
});
test('게시판을 옮긴 뒤에도 최초 응답의 주소, 표, 목록, 첨부 이름과 새 게시판 링크를 유지한다',async t=>{
  const value={...post,kind:'notice',attachments:[{url:'https://example.test/a',name:'안내서'}],
    bodyDocument:{type:'doc',content:[
      {type:'heading',content:[{type:'text',text:'예시 제목'}]},
      {type:'bulletList',content:[{type:'listItem',content:[{type:'paragraph',content:[{type:'text',text:'항목'}]}]}]},
      {type:'table',content:[{type:'tableRow',content:[{type:'tableCell',content:[{type:'paragraph',content:[{type:'text',text:'내용'}]}]}]}]}
    ]}};
  t.mock.method(globalThis,'fetch',async()=>Response.json({fields:{data:wrap(value)}}));
  const html=await (await request('entry.html?id=local-1')).text();
  assert.ok(html.includes('rel="canonical" href="https://www.jachicoop.com/entry.html?id=local-1"'));
  assert.ok(html.includes('href="notices.html" data-entry-board>공지사항'));
  assert.ok(html.includes(renderPostBody(value.bodyDocument)));
  assert.ok(html.includes('>안내서</a>'));
});
test('서버 글 화면은 자동 요약과 사진용 문단을 중복 표시하지 않는다',async t=>{
  const value={...post,...postText({paragraphs:['본문 첫 줄']},'')};
  t.mock.method(globalThis,'fetch',async()=>Response.json({fields:{data:wrap(value)}}));
  const view=async()=> (await (await request('entry.html?id=local-1')).text()).split('<body')[1];
  assert.equal((await view()).split('본문 첫 줄').length,2);
  const url='https://ik.imagekit.io/test/mock.jpg';
  Object.assign(value,{paragraphs:['포스터 요약'],summary:'포스터 요약',autoSummary:false,photoOnly:true,
    bodyPhotos:[{url,alt:'행사 안내',beforeParagraph:0}]});
  for (const rich of [false,true]) {
    if(rich)value.bodyDocument={type:'doc',content:[{type:'paragraph',content:[{type:'image',attrs:{src:url}}]}]};
    const html=await view();
    assert.equal(html.split('포스터 요약').length,2);
    assert.equal(html.split(url).length,2);
  }
});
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
