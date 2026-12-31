import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { boards, href } from '../modules/posts.js';
import catalog from '../modules/catalog.js';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const verification = new Set(['google9860b71c0823430f.html','naverff3ce995c3d3ac164419d2f477691137.html']);
const pages = readdirSync(root).filter(path => path.endsWith('.html') && !verification.has(path));
const site = 'https://www.jachicoop.com/';
test('없는 주소는 정적 파일 확인 뒤 404로 처리하고 구형 PNG 주소도 연결한다',()=>{
  const config=JSON.parse(read('vercel.json'));
  const routes=config.routes;
  const files=routes.findIndex(r=>r.handle==='filesystem');
  assert.ok(files>0);
  const fallback=routes[files+1];
  assert.equal(fallback.status,404);
  assert.equal(fallback.dest,'/404.html');
  assert.match('/missing/nested/page',new RegExp(fallback.src));
  assert.ok(config.functions['api/post-seo.mjs'].includeFiles.includes('404.html'));
  assert.ok(read('404.html').includes('href="/">길잡이 홈으로'));
  const old=['catalog-discussion-20261011','catalog-youth-autonomy-1','catalog-youth-autonomy-2','founding-general-assembly'];
  for(const name of old){
    const path='/'+name+'.png';
    const rule=routes.slice(0,files).find(r=>new RegExp(r.src).test(path));
    assert.equal(path.replace(new RegExp(rule.src),rule.dest),'/'+name+'.webp');
    const data=readFileSync(new URL(name+'.webp',root));
    assert.equal(data.toString('ascii',8,12),'WEBP');
  }
});
test('교육 요청서 대체 접수처와 행사 게시판 전용 선택 상자를 표시한다',()=>{
  assert.match(read('contact.html'),/교육 신청<\/a>[\s\S]+구글 로그인이 필요합니다\.[\s\S]+mailto:jachicoop@gmail\.com/);
  for(const [key,board] of Object.entries(boards)){
    assert.equal(read(board.href).includes('name="openOnly"'),key==='recruitment');
  }
});
test('두 정책의 시행일과 조합원 가입 항목 및 보유 기간 안내를 유지한다',()=>{
  for(const file of ['privacy.html','terms.html']){
    assert.match(read(file),/class="policy-date">시행일 2026년 11월 19일</);
  }
  assert.match(read('privacy.html'),/이름, 성별, 생년월일, 연락처, 이메일, 주소를 수집합니다\. 직업과 소속은 선택 사항입니다\. 미가입자의 자료는 절차 종료 후 파기/);
});
test('하단 정책 링크는 이용약관을 정확히 가리키고 현재 페이지만 표시한다',()=>{
  for(const page of ['privacy.html','terms.html','charter.html']){
    const nav=read(page).match(/<nav aria-label="하단 정책 안내">(.+?)<\/nav>/)[1];
    assert.match(nav,/<a href="terms.html"(?: aria-current="page")?>이용약관<\/a>/);
    const current=[...nav.matchAll(/href="([^"]+)" aria-current="page"/g)].map(m=>m[1]);
    assert.deepEqual(current,page==='charter.html'?[]:[page]);
  }
});
const locations = [...read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]);
const canonical = html => /<link rel="canonical" href="([^"]+)"/.exec(html)?.[1];

test('공개 페이지, 기본 게시글과 사이트맵의 대표 주소가 일치한다', () => {
  assert.equal(new Set(locations).size, locations.length);
  for (const page of pages) {
    const html = read(page);
    const expected = site + (page === 'index.html' ? '' : page);
    const redirect = html.includes('const destinations =');
    const hidden = /name="robots" content="noindex/.test(html);
    assert.equal(locations.includes(expected), !redirect && !hidden, page);
    if (!redirect && !hidden) {
      assert.equal(canonical(html), expected, page);
      assert.match(html, /<meta name="description" content="[^"]+"/, page);
      assert.match(html, /href="charter.html"/, page);
    }
  }
  for (const url of locations) {
    assert.ok(url.startsWith(site));
    assert.equal(canonical(read(url.slice(site.length) || 'index.html')), url);
  }
  for (const post of catalog) assert.ok(locations.includes(site + href(post.id)));
  assert.ok(read('robots.txt').includes('Sitemap: ' + site + 'sitemap.xml'));
});

test('내부 링크, 이미지, 스크립트와 이전 주소의 도착점을 찾을 수 있다', () => {
  for (const page of pages) {
    const html = read(page);
    const links = [...html.matchAll(/\b(?:href|src)="([^"]+)"/g)].map(m => m[1]);
    const redirects = /const destinations = (.*?);/.exec(html);
    if (redirects) links.push(...Object.values(JSON.parse(redirects[1])));
    for (const link of links) {
      const url = new URL(link, site + page);
      if (url.origin !== new URL(site).origin) continue;
      const file = url.pathname.slice(1) || 'index.html';
      assert.ok(existsSync(new URL(file, root)), page + ' → ' + link);
      if (url.hash && file.endsWith('.html')) {
        assert.ok(read(file).includes('id="' + url.hash.slice(1) + '"'), page + ' → ' + link);
      }
    }
  }
});

test('모든 게시판이 같은 검색 및 페이지 이동 도구를 제공한다', () => {
  for (const [key, board] of Object.entries(boards)) {
    const html = read(board.href);
    assert.ok(html.includes('data-local-board="' + key + '"'));
    for (const selector of ['data-expand', 'name="size"', 'name="from"', 'name="to"', 'name="topic"']) {
      assert.ok(html.includes(selector), board.href + ' ' + selector);
    }
  }
});


test('메인 슬라이드에는 내부 게시글만 연결하고 외부 기사 입력란은 두지 않는다', () => {
  const home = read('index.html');
  const block = home.slice(home.indexOf('<section class="hero"'), home.indexOf('id="stories"'));
  assert.match(block, /id="hero-title"/);
  assert.doesNotMatch(block, /slide-post|게시글 보기/);
  assert.match(block, /<em>바른 길<\/em>로!/);
  assert.match(block, /<em>자치교육<\/em>/);
  assert.doesNotMatch(block, /<a[^>]*href="https?:|slide-article|기사 읽기/);
  assert.doesNotMatch(home, /name="article"/);
  const defaults = JSON.parse(/id="hero-slides" type="application\/json">([^<]+)/.exec(block)[1]);
  assert.equal(/class="slide-photo-link" href="([^"]+)"/.exec(block)[1], defaults[0].post);
  assert.equal(/id="slide-title" href="([^"]+)"/.exec(block)[1], defaults[0].post);
  for (const slide of defaults) {
    assert.ok(!Object.hasOwn(slide, 'article'));
    if (slide.post) assert.match(slide.post, /^(?:post-[a-z0-9-]+\.html|entry\.html\?id=local-[a-z0-9-]+)$/);
  }
});

test('메인의 기존 여섯 구역 순서와 최신 글, 발간물, 활동 기록 연결을 유지한다', () => {
  const home = read('index.html');
  const ids = [...home.matchAll(/<section class="section [^"]+" id="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(ids, ['stories', 'education', 'about', 'participate', 'library', 'support']);
  assert.match(home, /data-home-newest[^>]*data-limit="4"/);
  for (const kind of ['publication', 'activity']) assert.ok(home.includes('data-feed="' + kind + '"'));
  const graph = JSON.parse(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/.exec(home)[1]);
  assert.deepEqual(graph['@graph'].map(item => item['@type']), ['WebSite', 'Organization']);
});

test('최신 글 머리에는 바로가기가 없고 참여 및 후원 영역에서 가입을 안내한다', () => {
  const home = read('index.html');
  assert.doesNotMatch(home.slice(home.indexOf('id="stories"'), home.indexOf('data-home-newest')), /<a\b|<button\b/);
  const actions = [...home.matchAll(/class="button join-action" href="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(actions, ['participation-guide.html', 'contact.html', 'member.html', 'support.html', 'member.html']);
});

test('소개와 연혁에서 창립총회, 설립인가, 법인성립, 개업 날짜를 구분한다', () => {
  assert.match(read('index.html'), /2026년 1월 9일[^<]+창립총회/);
  const origin = read('origin.html');
  assert.match(origin, /4월 16일[^<]+설립인가[^<]+5월 29일[^<]+설립등기[^<]+개업일은 7월 11일/);
  const dates = [...origin.matchAll(/datetime="(2026-\d\d-\d\d)"/g)].map(m => m[1]);
  assert.deepEqual(dates, [...dates].sort());
  assert.ok(dates.includes('2026-10-11') && dates.includes('2026-11-22'));
});

test('메인 사진, 재생 조작부와 스크롤 이동 대상이 함께 배포된다', () => {
  const home = read('index.html');
  const hero = home.slice(home.indexOf('<section class="hero"'), home.indexOf('id="stories"'));
  for (const label of ['이전 행사','다음 행사','자동 재생 일시정지']) {
    assert.ok(hero.includes('aria-label="' + label + '"'));
  }
  assert.match(hero, /href="#stories"/);
  assert.match(home, /href="home\.css\?v=/);
  assert.match(read('home.css'), /prefers-reduced-motion:reduce/);
  assert.ok(existsSync(new URL('modules/home-motion.js', root)));
});

test('다섯 국의 소개, 조직도, 통합검색이 같은 상세 설명을 가리킨다', () => {
  const org = read('organization.html');
  const intro = read('origin.html');
  const search = read('modules/pages.js');
  const roles = [...org.matchAll(/class="department-role" id="([a-z-]+)">\s*<dt>([^<]+)<\/dt>/g)];
  assert.equal(roles.length, 5);
  assert.equal(new Set(roles.map(m => m[1])).size, 5);
  for (const [, id, name] of roles) {
    assert.ok(org.includes('href="#' + id + '">' + name + '</a>'), name);
    assert.ok(intro.includes('href="organization.html#' + id + '">' + name + '</a>'), name);
    assert.ok(search.includes("'"+name+"','organization.html#"+id+"'"), name);
  }
});

test('상단 검색 버튼이 있는 모든 페이지에 메뉴와 검색 모듈이 함께 있다', () => {
  for (const page of pages) {
    const html = read(page);
    if (!html.includes('class="site-header"')) continue;
    for (const part of ['class="find-open"', 'id="primary-nav"', 'src="navigation.js', 'src="modules/pages.js', 'href="layout.css']) {
      assert.ok(html.includes(part), page+' '+part);
    }
  }
});

test('조직도 포럼 기록과 메인 기본 행사는 같은 공개 글을 가리킨다',()=>{
  const rootPage=read('index.html');
  const slides=JSON.parse(/id="hero-slides" type="application\/json">([^<]+)/.exec(rootPage)[1]);
  const forum=slides.find(item=>item.title.includes('교육감 공약 포럼'));
  assert.ok(forum && forum.post.startsWith('entry.html?id=local-'));
  assert.ok(read('organization.html').includes('href="'+forum.post+'"'));
  assert.equal(slides.length,(rootPage.match(/<img data-slide-image/g)||[]).length);
});

test('공통 메뉴의 소식, 자료실과 새 상점 위치가 모든 페이지에서 일치한다',()=>{
  for(const file of pages){
    const html=read(file);
    if(!html.includes('class="site-header"'))continue;
    const menu=html.split('id="mega-menu"')[1].split('</nav>')[0];
    const news=menu.split('aria-label="소식"')[1].split('</ul>')[0];
    const library=menu.split('aria-label="자료실"')[1].split('</ul>')[0];
    assert.ok(news.includes('activity-board.html'),file);
    assert.ok(!library.includes('activity-board.html'),file);
    assert.ok(library.includes('shop.html')&&library.includes('publications-board.html'),file);
  }
  assert.match(read('activity-board.html'),/<span>소식<\/span>/);
  assert.match(read('shop.html'),/id="edit-product"/);
  assert.ok(read('support.html').indexOf('id="support-method"')<read('support.html').indexOf('id="support-purpose"'));
});
