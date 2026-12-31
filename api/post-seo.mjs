import { boards, statusOf, recruitmentNotice, href } from '../modules/posts.js';
import { readFile } from 'node:fs/promises';
import firebaseConfig from '../firebase-config.js';
import { renderPostBody, imageAttributes } from '../post-body.mjs';
import { manualSummary } from '../modules/post-fields.js';

const site = 'https://www.jachicoop.com';
const collection = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents/cmsPosts`;
const postId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);
const readEntry = () => readFile(new URL('../entry.html', import.meta.url), 'utf8');
async function notFound(request) {
  const html = await readFile(new URL('../404.html', import.meta.url), 'utf8').catch(() =>
    '<!doctype html><html lang="ko"><meta charset="utf-8"><title>길잡이</title><h1>페이지를 찾을 수 없습니다</h1><a href="/">길잡이 홈으로</a></html>');
  return output(request, html, 404);
}
const readSitemap = () => readFile(new URL('../sitemap.xml', import.meta.url), 'utf8');
const hrefFor = id => '/' + href(id);

function firestoreValue(value) {
  if ('mapValue' in value) return firestoreFields(value.mapValue.fields);
  if ('arrayValue' in value) return (value.arrayValue.values ?? []).map(firestoreValue);
  if ('integerValue' in value) return Number(value.integerValue);
  return value.stringValue ?? value.booleanValue ?? value.timestampValue ?? null;
}

function firestoreFields(fields = {}) {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, firestoreValue(value)]));
}

function postData(document) {
  return firestoreFields(document.fields?.data?.mapValue?.fields);
}

async function firestoreRequest(endpoint, signal) {
  const response = await fetch(endpoint, { signal });
  if (![401, 403].includes(response.status) || !firebaseConfig.apiKey) return response;
  const registered = new URL(endpoint);
  registered.searchParams.set('key', firebaseConfig.apiKey);
  return fetch(registered, { signal });
}

async function readPost(id) {
  const response = await firestoreRequest(`${collection}/${id}`, AbortSignal.timeout(5000));
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Firestore returned ${response.status}`);
  return postData(await response.json());
}

function safeUrl(value, allowLocal = false) {
  if (typeof value !== 'string') return '';
  if (allowLocal && /^[a-z0-9_-]+\.(?:pdf|png|jpe?g|webp)$/i.test(value)) return value;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
  } catch {
    return '';
  }
  return '';
}

function renderBody(paragraphs, photos) {
  if (!Array.isArray(photos) || !photos.length) return paragraphs.map((paragraph) => `<p>${escape(paragraph)}</p>`);
  const atParagraph = new Map();
  for (const item of photos) {
    const url = safeUrl(item?.url);
    const position = item?.beforeParagraph;
    if (!url.startsWith('https://ik.imagekit.io/') || !Number.isInteger(position)
      || position < 0 || position > paragraphs.length) continue;
    const alt = typeof item.alt === 'string' ? item.alt.slice(0, 150) : '';
    if (!atParagraph.has(position)) atParagraph.set(position, []);
    atParagraph.get(position).push(`<img class="body-photo"${imageAttributes(url)} src="${escape(url)}" alt="${escape(alt)}" loading="lazy" decoding="async">`);
  }

  const body = paragraphs.flatMap((paragraph, index) => [
    ...(atParagraph.get(index) ?? []), `<p>${escape(paragraph)}</p>`,
  ]);
  return [...body, ...(atParagraph.get(paragraphs.length) ?? [])];
}

function renderPost(template, post, id) {
  const {title:board,href:boardHref} = boards[post.kind];
  const title = escape(post.title);
  const summary = manualSummary(post);
  const paragraphs = post.paragraphs.filter((paragraph) => typeof paragraph === 'string' && paragraph.trim());
  const bodyText = [...paragraphs.join(' ').replace(/\s+/g, ' ').trim()];
  const description = escape(bodyText.length > 155 ? `${bodyText.slice(0, 154).join('')}…` : bodyText.join(''));
  const canonical = `${site}${hrefFor(id)}`;
  const link = (value, label, allowLocal) => {
    const url = safeUrl(value, allowLocal);
    return url && label ? `<a class="text-link" href="${escape(url)}" rel="noreferrer">${escape(label)}</a>` : '';
  };
  const dataImage = typeof post.image === 'string' && post.image.length <= 700000
    && /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(post.image);
  const image = dataImage ? post.image : safeUrl(post.image, true);
  const photo = image && post.coverFromBody !== true
    ? `<figure class="post-photo"><img${imageAttributes(image)} src="${escape(image)}" alt="${escape(post.alt || post.title)}" decoding="async"></figure>`
    : '';
  const socialImage = image && !dataImage
    ? `\n  <meta property="og:image" content="${escape(new URL(image, site).href)}">`
    : '';
  const dateLabel = (value) => typeof value === 'string' ? value.slice(0, 10).replaceAll('-', '.') : '';
  const recruitment = post.recruitment ?? {};
  const publication = post.publication ?? {};
  const status = statusOf(post);
  const closed = status !== '모집 중';
  const notice = post.kind === 'recruitment' && recruitmentNotice(status);
  const facts = post.kind === 'recruitment' ? [
    ['행사 날짜', [dateLabel(post.date), recruitment.eventTime].filter(Boolean).join(' ')],
    ['장소', recruitment.place], ['대상', recruitment.audience], ['신청 마감', dateLabel(recruitment.deadline)],
    ['모집 상태', status],
  ] : post.kind === 'publication' ? [
    ['발행처', publication.publisher], [publication.dateLabel || '발간일', dateLabel(post.date)], ['열람 안내', publication.accessText],
  ] : [];
  const factItems = facts.filter(([, value]) => value)
    .map(([label, value]) => `<div><dt>${escape(label)}</dt><dd>${escape(value)}</dd></div>`).join('');
  const actions = [
    post.kind === 'recruitment' && !closed && link(recruitment.applicationUrl, '신청하기'),
    post.kind === 'publication' && link(publication.fileUrl, '파일 열기', true),
    post.kind === 'publication' && link(publication.previewUrl, publication.previewLabel || '미리보기', true),
    link(post.sourceUrl, post.sourceLabel || '관련 자료 보기'),
  ].filter(Boolean).join('');
  const attachments = Array.isArray(post.attachments) ? post.attachments
    .map((item) => link(item?.url, item?.name)).filter(Boolean) : [];
  const rich = renderPostBody(post.bodyDocument, undefined, {responsive:true});
  const body = [
    photo, ...(rich ? [`<div class="rich-body">${rich}</div>`] : renderBody(post.photoOnly ? [] : paragraphs, post.bodyPhotos)),
    factItems && `<dl class="entry-facts">${factItems}</dl>`,
    notice && `<p class="application-notice">${notice}</p>`,
    actions && `<div class="detail-actions">${actions}</div>`,
    attachments.length && `<section class="post-attachments"><h2>첨부파일</h2><ul>${attachments.map((item) => `<li>${item}</li>`).join('')}</ul></section>`,
  ].filter(Boolean).join('\n');

  return template
    .replace(/<title>[^<]*<\/title>/, () => `<title>${title} | 길잡이</title>`)
    .replace(/<meta name="robots"[^>]*>\s*/, '')
    .replace(/<meta name="description"[^>]*>/, () => `<meta name="description" content="${description}">
  <link rel="canonical" href="${escape(canonical)}">
  <meta property="og:type" content="article">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:url" content="${escape(canonical)}">${socialImage}`)
    .replace('data-local-post>', () => `data-local-post data-seed-post="${id}">`)
    .replace(/<a [^>]*data-entry-board[^>]*>[^<]*<\/a>/, () => `<a href="${boardHref}" data-entry-board>${board}</a>`)
    .replace(/data-entry-title>[^<]*</, () => `data-entry-title>${title}<`)
    .replace(/data-entry-meta hidden><\/p>/, () => `data-entry-meta><span></span> ${escape(post.topic)} · ${dateLabel(post.date)}</p>`)
    .replace(/data-entry-summary hidden><\/p>/, () => summary
      ? `data-entry-summary>${escape(summary)}</p>` : 'data-entry-summary hidden></p>')
    .replace(/href="[^"]+" data-post-back/, () => `href="${boardHref}" data-post-back`)
    .replace(/(<article class="post-body" data-entry-body>)[\s\S]*?(<\/article>)/, (_, open, close) => `${open}\n${body}\n${close}`);
}

async function makeSitemap() {
  const staticXml = await readSitemap();
  const entries = new Map([...staticXml.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((match) => [match[1], '']));
  const endpoint = new URL(collection);
  endpoint.searchParams.set('pageSize', '300');
  for (const field of ['data.id', 'data.deleted', 'data.kind', 'data.title']) {
    endpoint.searchParams.append('mask.fieldPaths', field);
  }
  const signal = AbortSignal.timeout(6500);
  let token;
  do {
    if (token) endpoint.searchParams.set('pageToken', token);
    const response = await firestoreRequest(endpoint, signal);
    if (!response.ok) throw new Error(`Firestore returned ${response.status}`);
    const { documents = [], nextPageToken } = await response.json();
    for (const document of documents) {
      const post = postData(document);
      const id = document.name?.split('/').at(-1);
      if (id !== post.id || !id || !postId.test(id)) continue;
      const url = site + hrefFor(id);
      if (post.deleted === true) entries.delete(url);
      else if (post.title && Object.hasOwn(boards, post.kind)) {
        entries.set(url, document.updateTime?.slice(0, 10) ?? '');
      }
    }
    token = nextPageToken;
  } while (token);

  const urls = Array.from(entries, ([url, lastmod]) => {
    const modification = /^\d{4}-\d{2}-\d{2}$/.test(lastmod) ? `<lastmod>${lastmod}</lastmod>` : '';
    return `  <url><loc>${escape(url)}</loc>${modification}</url>`;
  });
  return staticXml.replace(/(<urlset[^>]*>)[\s\S]*<\/urlset>/, (_, open) => `${open}\n${urls.join('\n')}\n</urlset>`);
}

function output(request, body, status = 200, type = 'text/html', headers = {}) {
  return new Response(request.method === 'HEAD' ? null : body, {
    status,
    headers: { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store', ...headers },
  });
}

const minimalEntry = `<!doctype html>
<html lang="ko">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="description" content="자치교육사회적협동조합 길잡이 게시글">
<title>게시글 | 길잡이</title>
<link rel="stylesheet" href="/styles.css">
<link rel="icon" href="/favicon.ico">
<script src="/content-api.js" defer></script>
<script type="module" src="/preview-posts.js?v=1217"></script>
<script src="/site.js" defer></script>
<main class="wrap page-body" data-local-post>
  <nav class="page-breadcrumb"><a href="/">길잡이 홈</a><a href="/activity-board.html" data-entry-board>게시판</a></nav>
  <p class="eyebrow" data-entry-meta hidden></p>
  <h1 data-entry-title>게시글</h1>
  <p class="page-summary" data-entry-summary hidden></p>
  <nav class="post-nav" data-post-nav><a href="/activity-board.html" data-post-back>← 뒤로가기</a></nav>
  <article class="post-body" data-entry-body><p data-entry-empty>게시글을 찾을 수 없습니다.</p></article>
</main>
</html>`;

function browserEntry(template, id) {
  return template
    .replace('data-local-post>', () => `data-local-post data-seed-post="${escape(id)}">`)
    .replace(/(<p data-entry-empty>)[^<]*/, '$1게시글을 불러오는 중입니다.');
}

export async function GET(request) {
  const { pathname, searchParams } = new URL(request.url);
  const seed = /^\/post-([a-z0-9-]+)\.html$/.exec(pathname)?.[1]
    ?? (searchParams.get('mode') === 'built-in' ? searchParams.get('seed') : null);
  const id = seed ?? searchParams.get('id');
  const sitemap = pathname === '/sitemap.xml' || searchParams.get('mode') === 'sitemap';
  const validId = id && id.length <= 1500 && postId.test(id) && (seed ? !id.startsWith('local-') : id.startsWith('local-'));
  let template = minimalEntry;
  try {
    if (sitemap) return output(request, await makeSitemap(), 200, 'application/xml');
    template = await readEntry().catch((error) => {
      console.warn('Post template unavailable', error.code ?? error.name);
      return minimalEntry;
    });
    if (!validId) return notFound(request);
    const post = await readPost(id);
    if (post?.deleted === true) return notFound(request);
    if (post?.id === id && typeof post.title === 'string' && post.title.trim()
      && Object.hasOwn(boards, post.kind) && Array.isArray(post.paragraphs) && post.paragraphs.length) {
      return output(request, renderPost(template, post, id));
    }
    if (post) return notFound(request);
    if (seed) {
      const builtIn = await readFile(new URL(`../post-${id}.html`, import.meta.url), 'utf8').catch((error) => {
        if (error.code === 'ENOENT') return null;
        throw error;
      });
      if (builtIn) return output(request, builtIn);
    }
    return notFound(request);
  } catch (error) {
    console.error('Unable to serve post SEO response', sitemap ? 'sitemap' : 'entry', error.message);
    if (sitemap) return output(request, '잠시 후 다시 시도해 주세요.', 503, 'text/plain', { 'Retry-After': '60' });
    if (!validId) return notFound(request);
    return output(request, browserEntry(template, id), 503, 'text/html', { 'Retry-After': '60' });
  }
}

export const HEAD = GET;
