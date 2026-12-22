# 길잡이 홈페이지 개발 안내

## 어디부터 보면 될까

| 변경할 기능 | 시작할 파일 | 함께 확인할 부분 |
| --- | --- | --- |
| 게시판 이름과 순서, 공개 여부, 모집 기간 | modules/posts.js | 메뉴, 각 HTML 제목, 고정 글과 한국 날짜 경계 |
| 게시판 조건과 페이지 | modules/board.js | history.state 복원, 모바일 기본값, 페이지 크기 0은 전체 |
| 첫 화면의 최신 글과 자료실 | preview-posts.js의 showHome | modules/posts.js, index.html, layout.css |
| 메인 화면 애니메이션 | home.css, modules/home-motion.js | 5초 주기는 modules/carousel.js에서 설정한다. 동작 줄이기, 빠른 연속 전환, 사진이 없거나 한 장인 상태를 함께 확인한다. |
| 첫 화면의 행사 사진과 슬라이드 편집 | modules/carousel.js | 사진과 제목에 같은 내부 게시글 주소를 지정하고, 연결할 글이 없으면 양쪽 링크를 모두 해제 |
| 통합검색과 글 상세 기능 | modules/pages.js | 모의 데이터로 삭제·복원, 공유 주소 확인 |
| 작성·수정·삭제 | preview-posts.js | editor.css, admin-posts.html |
| 서식과 사진 | tiptap-post-editor.mjs | modules/toolbar.js, selection.js, collage.js |
| 저장한 본문 표시 | post-body.mjs | 브라우저와 서버가 같이 사용. modules/legacy-body.js는 이전 HTML 호환용 |
| 임시 글과 운영 도구 | modules/drafts.js, workspace.js, backup.js | firestore-cms.js, firestore.rules |
| 인증 및 데이터 | content-api.js, firestore-cms.js | site.js, firebase-config.js |
| 검색엔진 응답 | vercel.json, api/post-seo.mjs | entry.html, post-*.html, sitemap.xml, robots.txt |
| 이미지 업로드 | image-attachment.js, api/imagekit-upload.mjs | 서버 환경변수와 관리자 확인 |
| 정관, 약관, 개인정보 | charter.html, terms.html, privacy.html | charter.pdf를 다시 출력하고 본문을 대조 |

## 변경하기 전에

- 게시글 주소, 분류, 삭제 판단은 여러 화면에서 같은 결과가 나와야 한다. modules/posts.js를 우선 고친다. modules/catalog.js는 초기 게시글 전용이며 cmsPosts의 같은 ID가 항상 우선한다. 정적 글을 바꾸면 해당 post-*.html과 메타데이터도 함께 검토한다.
- 브라우저의 server.request는 데이터 접근을 통일한 함수다. /api/post, /api/drafts, /api/trash 등은 Firestore SDK로 연결된다. 실제 Vercel 함수는 api 폴더의 두 파일이다. Firestore 보안 규칙은 GitHub에 커밋해도 자동 게시되지 않는다.
- 로그인은 Firebase Authentication의 세션을 쓰고 관리자임을 cmsAdmins/{uid}의 enabled로 확인한다. 권한이 바뀌어도 클라이언트의 버튼 숨김에 의존하지 않는다. cmsPosts와 cmsSettings/hero는 공개다. 임시저장 자료와 사진 조각은 본인 계정 아래 drafts, draftParts에, 휴지통은 관리자 전용 cmsTrash에 둔다.
- 수정 충돌은 revision으로 감지한다. 트랜잭션에서 모든 읽기를 쓰기보다 먼저 처리한다. 공개 글과 임시 문서를 같은 트랜잭션에서 갱신하고, 성공 후 이 기기의 임시 글을 지운다. 이미지 전송은 트랜잭션 밖에서 일어나므로 등록 실패 후 ImageKit에 남은 파일을 확인한다.
- 본문 원본은 bodyDocument다. paragraphs는 검색과 이전 형식 호환용이다. 새 노드를 만들 때는 저장, 편집 재진입, 공개 렌더링, 미리보기, 이미지 수집 및 대체 텍스트 처리를 함께 작성한다. 이전 bodyHtml은 허용 목록을 거친다. 미리보기용 blob 주소를 공개 데이터에 저장하지 않는다.
- Tiptap과 ProseMirror는 admin-posts.html의 importmap에서 버전을 관리한다. 같은 플러그인의 서로 다른 인스턴스가 중복 등록되지 않게 전체 버전을 함께 검증한다. vendor의 JSZip은 관리자가 백업할 때만 불러온다. 라이선스 고지를 유지한다.
- 공개 글의 최초 응답은 서버 함수가 생성한다. 비어 있는 entry.html은 noindex 템플릿이다. 정상 게시물은 이를 제거하고 제목·요약·대표 주소를 출력한다. 삭제된 글은 404, 일시 장애는 503으로 구분한다. 정책 페이지의 noindex와 관리자 접근 권한은 별개다.

## 검토와 성능

1. 프로젝트 루트에서 Node.js 22 이상으로 `node --test`를 실행한다. 별도 설치가 필요 없다. tests/site.test.mjs는 페이지·링크·기본 사이트맵 일치를, posts.test.mjs는 정렬·본문·검색 응답을, cms.test.mjs는 모의 저장소의 트랜잭션을 검사한다.
2. 실제 배포 전에는 테스트 Firebase 프로젝트 또는 에뮬레이터에서 비로그인, 일반 계정, 관리자 두 명으로 보안 규칙을 검증한다. 공개 글 읽기와 관리 권한, 다른 계정의 임시 글 읽기 거부, 만료와 동시 수정 충돌을 포함한다. 모의 테스트로는 보안 규칙과 외부 서비스 연결을 검증할 수 없다.
3. 화면 변경 시 키보드 이동, 390px과 1366px 폭, 긴 제목, 빈 목록, 네트워크 오류를 확인한다. 공통 메뉴는 HTML마다 들어 있다. 링크 변경은 모든 본문 페이지와 navigation.js에 반영한다.
4. 소개 페이지에서는 전체 게시글을 미리 읽지 않는다. 검색과 관련 글이 동시에 필요하면 진행 중인 요청을 공유한다. 현재 페이지 나누기는 화면에 그리는 건수를 줄인다. 목록 데이터는 여전히 전체를 읽으므로 게시글이 늘면 Firestore 읽기 횟수와 전송량을 측정하고 요약 문서와 커서 방식의 도입을 검토한다.
5. 변경 이유가 코드만으로 드러나지 않을 때 주석을 남긴다. 예를 들어 삭제 표시를 유지하는 이유, 임시 사진을 조각내는 제약, 외부 호출 실패 시 보존할 데이터다. 과거 수정 내역은 Git에서 관리하고 주석과 테스트가 현재 동작을 설명하는지 같이 검토한다.

## 참고 자료

- [Google Engineering Practices – 코드 검토 기준과 주석](https://google.github.io/eng-practices/review/reviewer/looking-for)
- [web.dev – 레이아웃 계산과 반복 작업](https://web.dev/articles/avoid-large-complex-layouts-and-layout-thrashing)
- [Cloud Firestore – TTL 정책](https://firebase.google.com/docs/firestore/ttl)
- [개인정보 포털 – 처리방침 작성지침](https://www.privacy.go.kr/front/bbs/bbsView.do?bbsNo=BBSMSTR_000000000049&bbscttNo=20885)
