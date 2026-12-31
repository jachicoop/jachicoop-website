import {imagesOf} from '../post-body.mjs';

export function recruitmentDateError({date, opens, deadline}) {
  if (!date) return ['date', '행사 날짜를 입력해 주세요.'];
  if (!deadline) return ['deadline', '신청 마감일을 입력해 주세요.'];
  if (opens && opens > deadline) return ['opens', '모집 시작일은 신청 마감일과 같거나 그보다 빨라야 합니다.'];
  if (deadline > date) return ['deadline', '신청 마감일은 행사 날짜와 같거나 그보다 빨라야 합니다.'];
}

function filenameLabel(photo, drafts, previous) {
  const alt = photo.alt?.trim() || '';
  const name = drafts.get(photo.src)?.file?.name;
  // Older drafts prefilled a filename. It does not count as a written description.
  if (!name) return previous.get(photo.src) === alt;
  return [name, name.replace(/\.[^.]+$/, '')].some(s => s.slice(0,150).trim() === alt);
}

export function postText(body, input, drafts = new Map(), original) {
  const manual = input.trim();
  const photoOnly = !body.paragraphs.length;
  const photos = body.bodyDocument ? imagesOf(body.bodyDocument) : (body.photos || []).map(p => p.image);
  // After publication the file object is gone. Keep only the indexes of automatic labels.
  const previous = new Map();
  if (original?.filenameAltIndexes?.length) {
    const saved = original.bodyDocument ? imagesOf(original.bodyDocument) : original.bodyPhotos;
    for (const index of original.filenameAltIndexes) {
      const photo = saved?.[index];
      if (photo) previous.set(photo.src || photo.url, photo.alt?.trim());
    }
  }
  const filenameAltIndexes = photos.flatMap((p,i) => filenameLabel(p, drafts, previous) ? [i] : []);
  let paragraphs = body.paragraphs;
  if (photoOnly) {
    if (!photos.length) throw Error('본문에 글이나 사진을 넣어 주세요.');
    const text = manual || photos.find((p,i) => !filenameAltIndexes.includes(i) && p.alt?.trim())?.alt.trim();
    if (!text) throw Error('사진만 있는 글은 목록에 보일 요약이나 사진 설명을 직접 써 주세요. 파일명은 설명으로 사용할 수 없습니다.');
    // Firestore and search require at least one paragraph. It is not visible body text.
    paragraphs = [text];
  }
  const first = [...paragraphs[0].replace(/\s+/g, ' ')];
  const summary = manual || (first.length > 135 ? first.slice(0,134).join('') + '…' : first.join(''));
  return {paragraphs, summary, autoSummary: !manual, photoOnly, filenameAltIndexes};
}

export function manualSummary(post) {
  return post?.autoSummary === true ? '' : post?.summary || '';
}
