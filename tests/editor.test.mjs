import test from 'node:test';
import assert from 'node:assert/strict';
import {photoFiles,tableFromClipboard,splitTSV} from '../modules/paste.js';
import {readAttachments} from '../modules/attachments.js';
import {imagesOf,renderPostBody} from '../post-body.mjs';
import {published,ordered,href} from '../modules/posts.js';

const text=value=>({type:'text',text:value});
const block=(type,...content)=>({type,content});
const doc=(...items)=>block('doc',...items);
const clip=plain=>({getData:key=>key==='text/plain'?plain:''});

test('스프레드시트의 빈 칸과 셀 안의 줄바꿈을 보존한다',()=>{
  const input='순서\t시간\t장소\r\n1\t\t"1층\n교육실"\r\n2\t15시\t\r\n';
  assert.deepEqual(splitTSV(input),[['순서','시간','장소'],['1','','1층\n교육실'],['2','15시','']]);
  const table=tableFromClipboard(clip(input));
  const html=renderPostBody(doc(table));
  assert.equal(html.match(/<tr>/g).length,3);
  assert.equal(html.match(/<td>/g).length,9);
  assert.match(html,/<td><p>1층<\/p><p>교육실<\/p><\/td>/);
  assert.equal(tableFromClipboard(clip('일반 글\n줄바꿈')),null);
});

test('소제목과 두 목록, 표를 임시저장 후에도 같은 HTML로 표시한다',()=>{
  const heading=block('heading',text('일정 <예시>'));
  const item=block('listItem',block('paragraph',text('차례')));
  const orderedList={...block('orderedList',item),attrs:{start:3}};
  const table=tableFromClipboard(clip('순서\t설명\n1\t<안내>'));
  const original=doc(heading,block('bulletList',item),orderedList,table);
  const html=renderPostBody(JSON.parse(JSON.stringify(original)));
  assert.equal(html,renderPostBody(original,new Map()));
  assert.match(html,/<h2>일정 &lt;예시&gt;<\/h2>/);
  assert.match(html,/<ul><li><p>차례<\/p><\/li><\/ul>/);
  assert.match(html,/<ol start="3"><li>/);
  assert.match(html,/&lt;안내&gt;/);
});

test('표의 병합 범위와 번호 목록 시작 값은 숫자만 허용한다',()=>{
  const attrs={rowspan:2,colspan:'2" onclick="alert(1)',start:'1" onclick="x'};
  const header={...block('tableHeader',block('paragraph',text('병합'))),attrs};
  const html=renderPostBody(doc(block('table',block('tableRow',header)),{...block('orderedList'),attrs}));
  assert.match(html,/<th rowspan="2">/);
  assert.doesNotMatch(html,/onclick|colspan=|start=/);
});

test('목록과 표 안의 사진, 콜라주를 순서대로 수집하고 임시 주소는 공개하지 않는다',()=>{
  const photo={src:'blob:local-photo',alt:'행사 준비'};
  const other={src:'https://ik.imagekit.io/test/2.jpg',alt:'발표'};
  const body=doc(block('bulletList',block('listItem',block('paragraph',{type:'image',attrs:photo}))),
    block('table',block('tableRow',block('tableCell',block('paragraph',{type:'collage',attrs:{photos:[other]}})))));
  assert.deepEqual(imagesOf(body),[photo,other]);
  assert.match(renderPostBody(body,new Map([[photo.src,true]])),/blob:local-photo/);
  assert.doesNotMatch(renderPostBody(body),/blob:/);
  assert.match(renderPostBody(body),/발표/);
});

test('붙여넣기에서 파일과 항목이 함께 들어와도 사진을 두 번 넣지 않는다',()=>{
  const file={name:'test.png',type:'image/png'};
  const item={kind:'file',type:file.type,getAsFile:()=>file};
  assert.deepEqual(photoFiles({files:[file],items:[item]}),[file]);
  assert.deepEqual(photoFiles({items:[item]}),[file]);
  assert.deepEqual(photoFiles(clip('글')),[]);
});

test('첨부파일의 이름과 주소를 짝지어 저장하고 빠진 주소와 중복을 알린다',()=>{
  const form=(...rows)=>({querySelectorAll:()=>rows.map(([name,url])=>({
    querySelector:s=>({value:s==='[data-name]'?name:url})
  }))});
  const a=['참가 안내','https://example.test/a.pdf'];
  const b=['','https://example.test/b.pdf'];
  assert.deepEqual(readAttachments(form(a,['',''],b)),[{name:a[0],url:a[1]},{name:'첨부파일 2',url:b[1]}]);
  assert.throws(()=>readAttachments(form(['안내',''])),/주소/);
  assert.throws(()=>readAttachments(form(a,a)),/두 번/);
  assert.throws(()=>readAttachments(form(['이름','http://example.test/test'])),/HTTPS/);
});

test('게시판 이동 후 기본 글과 새 글 모두 주소가 같고 원래 게시판에 중복되지 않는다',()=>{
  for(const id of ['budget','local-123']){
    const seed={id,kind:'activity',date:'2026-12-30',paragraphs:['글']};
    const moved={...seed,kind:'notice'};
    const posts=published([moved],[seed]);
    assert.equal(href(posts[0].id),href(id));
    assert.deepEqual(ordered(posts,'activity'),[]);
    assert.deepEqual(ordered(posts,'notice'),[moved]);
  }
});
