# 라이선스 보고서 (루펠 홈페이지 · 영상 분석 도구)

- 확인한 날: 2026-12-15
- 대상: `beta2-site-refactor` 폴더 (홈페이지 + `video/` 영상 분석 도구)
- 목적: 유료 강습 사이트와 유료 AI 영상 분석에 써도 되는지 확인
- 이 문서는 조사 결과입니다. 법률 자문이 아닙니다.

**확인 상태 읽는 법**

| 표시 | 뜻 |
|---|---|
| 확인함 | 공식 저장소·공식 문서 원문을 직접 읽었습니다. |
| 일부 확인 | 일부만 원문으로 확인했습니다. 나머지는 못 읽었습니다. |
| 확인 못 함 | 원문을 찾지 못했거나 열 수 없었습니다. |

**결론 먼저**

1. 문제는 한 곳입니다. **뼈대 모델(RTMPose) 파일**은 유료 서비스에 써도 된다는 확인이 없습니다.
2. 나머지 도구(실행 라이브러리, 사람·자전거 찾기 모델, 영상 저장 도구, 폰트)는 유료 서비스에 쓸 수 있습니다. 표시 의무만 지키면 됩니다.
3. 지금 사이트에는 오픈소스 표시가 하나도 없습니다. 페이지 하나만 만들면 해결됩니다.

---

## 1. 한눈에 보기

| 이름·버전 | 원본 출처 | 라이선스 | 상업적 사용 | 유료 서비스 제공 | 재배포 (우리 서버에 두고 내려보내기) | 표시 의무 | 추가 비용·계약 가능성 | 확인 상태 |
|---|---|---|---|---|---|---|---|---|
| onnxruntime-web 1.31.1 (뼈대 모델을 돌리는 도구) | https://github.com/microsoft/onnxruntime | MIT | 가능 | 가능 | 가능 | 저작권 문구와 MIT 문구 유지 | 없음 | 확인함 |
| @mediapipe/tasks-vision 1.4.0 (사람·자전거 찾기 도구) | https://github.com/google-ai-edge/mediapipe | Apache-2.0 | 가능 | 가능 | 가능 | 라이선스 사본, NOTICE 파일 | 없음. 단, 사용 통계가 구글로 간다는 안내가 NOTICE에 있습니다(6번 참고) | 확인함 |
| EfficientDet-Lite0 float16 (사람·자전거 찾기 모델) | https://storage.googleapis.com/mediapipe-models/ (공식 문서가 지금 안내하는 곳: https://huggingface.co/litert-community/MediaPipe-ObjectDetector-EfficientDet-Lite0 ) | Apache-2.0 (공식 모델 카드). 학습 데이터는 COCO | 가능 | 가능 | 가능 | 라이선스 사본 | 없음 | 일부 확인 (모델 카드는 확인. 우리가 받는 옛 주소의 파일과 같은 파일인지는 대조하지 않음) |
| **RTMPose-m Halpe26 256x192** (`rtmpose-m-halpe26.onnx`, 55MB) | https://download.openmmlab.com/mmpose/v1/projects/rtmposev1/onnx_sdk/rtmpose-m_simcc-body7_pt-body7-halpe26_700e-256x192-4d3e73dd_20230605.zip | **파일(가중치) 라이선스 표시 없음.** 코드만 Apache-2.0 | **불확실. 허용 확인 안 됨** | **불확실** | **불확실** (지금 홈페이지 저장소에 올려 두어 누구나 내려받을 수 있는 구조) | 정해진 것 없음 | **있음.** 학습 데이터 권리자의 허락·계약이 필요할 수 있음 | 출처: 확인함 / 사용 허용: 확인 못 함 |
| **RTMPose-l Halpe26 384x288** (`rtmpose-l-384.onnx` 두 조각, 113MB) | https://download.openmmlab.com/mmpose/v1/projects/rtmposev1/onnx_sdk/rtmpose-l_simcc-body7_pt-body7-halpe26_700e-384x288-734182ce_20230605.zip | 위와 같음 | **불확실** | **불확실** | **불확실** | 정해진 것 없음 | **있음** | 출처: 확인함 / 사용 허용: 확인 못 함 |
| mediabunny 1.66.7 (mp4 저장 도구) | https://github.com/Vanilagy/mediabunny | MPL-2.0 | 가능 | 가능 | 가능. 이 도구의 소스를 고쳐서 배포하면 고친 파일을 공개해야 함 | 라이선스·저작권 머리말 유지 | 없음 | 확인함 |
| H.264(AVC) 영상 저장. 브라우저에 들어 있는 인코더 사용 | https://www.via-la.com/licensing-programs/avc-h-264/ | 특허 사용 계약 (오픈소스 아님) | 코덱 값은 보통 브라우저·운영체제·기기 회사가 냄 | 지금 구조에서 사이트가 낼 항목은 찾지 못함. 단정은 못 함 | 해당 없음 (우리는 코덱을 배포하지 않음) | 없음 | 유료 영상을 우리가 직접 팔거나 틀어 주면 생길 수 있음 | 일부 확인 |
| HEVC(H.265) 영상 읽기. 브라우저에 들어 있는 디코더 사용 | https://www.via-la.com/licensing-programs/hevc-vvc/ , https://accessadvance.com/ | 특허 사용 계약 | 기기·제품 회사 대상 | 위와 같음 | 해당 없음 | 없음 | 유료 스트리밍을 하면 별도 확인 필요 | 일부 확인 |
| Noto Sans KR (Google Fonts에서 불러옴) | https://github.com/google/fonts/tree/main/ofl/notosanskr | SIL OFL 1.1 | 가능 | 가능 | 가능. 폰트만 따로 파는 것은 금지. 우리 서버에 두면 OFL 사본 포함 | 구글 서버에서 불러오는 동안은 없음 | 없음 | 일부 확인 (폰트 라이선스는 확인. Google Fonts 이용 안내·개인정보 안내는 못 읽음) |
| @playwright/test 1.66.0 (자동 시험 도구. `package.json`에는 ^1.50.0) | https://github.com/microsoft/playwright | Apache-2.0 | 가능 | 손님에게 나가지 않음 | 배포하지 않음 | 없음 | 없음 | 확인함 |
| jsDelivr CDN (위 도구 3개를 내려 주는 곳) | https://www.jsdelivr.com/ | 서비스 약관 | 공식 소개글: 무료, 실서비스용 | 가능으로 보임 | 해당 없음 | 없음 | 없음. 대신 서비스 보장이 없음 | 일부 확인 (약관 원문은 못 읽음) |
| Google Apps Script 주소 (신청·인원 수 연결) | 헤드 코치 구글 계정 | 구글 약관 | 확인 못 함 | 확인 못 함 | 해당 없음 | 없음 | 사용량 한도가 있을 수 있음 | 확인 못 함 |
| 사진 7장, 로고 1개 | 헤드 코치 자료 | 헤드 코치 소유로 들었음 | 헤드 코치 확인 필요 | 헤드 코치 확인 필요 | 헤드 코치 확인 필요 | - | 찍은 사람·찍힌 사람 동의 | 확인 못 함 (제가 확인할 수 없음) |
| 네이버 지도·인스타그램 링크 | - | 단순 링크 | 문제 없음 | 문제 없음 | 해당 없음 | 없음 | 없음 | 확인함 (코드에 링크만 있음) |

---

## 2. 가장 주의할 것

### 1순위. 뼈대 모델(RTMPose) 파일: 유료 사용 허용이 확인되지 않습니다

**무엇이 문제인지**

- 인수인계 기록에는 "OpenMMLab 공식 주소, Apache 2.0"이라고 적혀 있습니다.
- "공식 주소"는 맞습니다. 우리 파일 두 개가 공식 묶음 파일 속 `end2end.onnx`와 크기·검사값(CRC32)이 똑같습니다.
- "Apache 2.0"은 **코드**의 라이선스입니다. **모델 파일(가중치)**에 대한 라이선스는 어디에도 적혀 있지 않습니다.
- 이 모델은 공개 데이터 7종(body7)으로 학습했습니다. 그중 일부는 상업 사용을 금지하거나, 조건 표시가 아예 없습니다.
- 모델을 만든 사람도 "데이터셋의 상업 라이선스를 하나하나 확인하지 않았다"고 답했습니다.
- 우리는 이 파일을 홈페이지 저장소(깃허브)에 올려 손님 브라우저로 내려보냅니다. 쓰는 것에 더해 "재배포"까지 하는 셈입니다.

**근거**

| 내용 | 출처 |
|---|---|
| MMPose 저장소 라이선스는 Apache-2.0 | https://github.com/open-mmlab/mmpose/blob/main/LICENSE |
| RTMPose 설명서에는 라이선스 문장이 없음. 학습 데이터 7종 목록만 있음 | https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose |
| MPII 데이터: 공식 페이지에 "Commercial use is not allowed" 라고 적혀 있음 | MPII 내려받기 페이지 (7번 목록) |
| AI Challenger, CrowdPose, Halpe: 저장소에 라이선스 표시 없음. AI Challenger는 2022년 문의에 답이 없음 | 각 저장소 (7번 목록) |
| COCO: 주석은 CC BY 4.0. 사진 저작권은 COCO 쪽에 없고 Flickr 약관을 따름 | COCO 이용 약관 |
| PoseTrack18, sub-JHMDB: 공식 사이트가 열리지 않아 확인 못 함 | - |
| 2022년 관리자 답: 일부 학습 데이터는 상업 사용을 금지하니 데이터 라이선스를 확인하라 | mmpose 이슈 #1437 |
| 2024년 만든 사람 답: body7 모델 상업 사용 질문에 "자유롭게 쓰라"는 한 줄. 데이터 라이선스 후속 질문에는 답 없음 | mmpose 이슈 #3062 |
| 2026-11-07 만든 사람 답: **바로 이 파일**에 대한 질문에 "데이터셋 상업 라이선스를 일일이 확인하지 않았다. 직접 살펴보라" | rtmlib 이슈 #65 |
| 2026-10-07부터 **바로 이 파일**의 상업 사용·브라우저 배포를 묻는 글이 열려 있음. 관리자 답 없음 | mmpose 이슈 #3275 |
| 비슷한 사례(다른 데이터): COCO-WholeBody 권리자가 "상업 사용은 먼저 상업 라이선스를 받아야 한다"고 답했다는 글. 제3자가 옮긴 글이라 원문은 확인 못 함 | rtmlib 이슈 #65 |

**정리:** "써도 된다"는 공식 문서는 없습니다. "안 된다"는 공식 문서도 없습니다. 학습 데이터 중 최소 1종은 상업 사용 금지를 명시했습니다. 이 상태로 유료 기능을 여는 것은 권하지 않습니다.

**할 수 있는 선택**

| 선택 | 내용 | 평가 |
|---|---|---|
| A. 모델 바꾸기 | MediaPipe Pose Landmarker로 교체 (5번 참고) | 가장 확실합니다. 정확도가 내려갑니다. |
| B. 허락 받기 | OpenMMLab과 데이터 권리자에게 서면 허락 요청 | 답이 올 가능성이 낮습니다. 같은 질문이 두 달 넘게 답 없이 열려 있습니다. |
| C. 직접 학습 | 허용이 분명한 데이터와 헤드 코치 영상으로 새로 학습 | 시간과 비용이 큽니다. 장기 계획으로 맞습니다. |
| D. 그대로 쓰기 | 변호사에게 위험을 확인받고 감수 | 변호사 확인 없이 유료로 여는 것은 권하지 않습니다. |

**권장:** 유료 분석을 열기 전에 A로 바꿉니다. 지금의 무료 시험판 동안에는 그대로 두되, 유료 전환 날짜를 A 완료 뒤로 잡습니다. 무료 시험판이라도 사업 홍보용 사이트라서 위험이 0은 아닙니다.

### 2순위. 오픈소스 표시가 사이트에 없습니다

- 무엇이 문제인지: 저장소에 `LICENSE`·`NOTICE` 파일이 없고, 사이트에도 표시 페이지가 없습니다.
- 지금은 도구를 CDN에서 바로 불러옵니다. 우리가 파일을 직접 나눠 주는 것이 아니라서 의무가 약합니다.
- 하지만 도구를 우리 서버로 옮기는 순간 의무가 생깁니다. 모델 파일은 이미 우리 저장소에서 내려보내고 있습니다.
- mediabunny는 CDN이 자동으로 묶어 준 파일(`+esm`)을 받는데, 이 파일에는 원래 있던 저작권 머리말이 빠져 있습니다. 우리 쪽에서 표시해 두는 것이 안전합니다.
- 할 수 있는 선택: 4번의 초안으로 "오픈소스 라이선스" 페이지를 하나 만듭니다. 반나절 일입니다.

### 3순위. 남의 서버에 기대는 구조

- 무엇이 문제인지: 도구 3개는 jsDelivr에서, 사람·자전거 찾기 모델은 구글 저장소에서 바로 받습니다. 두 곳 모두 우리와 계약이 없습니다. 멈추면 유료 분석도 멈춥니다.
- 근거: jsDelivr 공식 소개글은 "무료, 실서비스에 써도 됨"이라고 설명합니다. 약관 원문은 읽지 못했습니다. 구글 공식 문서는 모델 내려받는 곳을 이미 Hugging Face로 바꿔 안내합니다. 옛 주소가 언제까지 열려 있을지 모릅니다.
- 할 수 있는 선택: 유료로 열기 전에 도구와 모델을 우리 서버로 옮깁니다. 라이선스(MIT, Apache-2.0, MPL-2.0)는 모두 이것을 허용합니다. 옮기면 4번의 표시가 꼭 필요합니다.
- 이것은 라이선스 위반 문제가 아니라 운영 위험입니다.

### 4순위. 영상 코덱 특허 (H.264 / HEVC)

- 무엇이 문제인지: H.264와 HEVC는 무료 기술이 아닙니다. 특허 묶음(특허 풀)에 사용료를 내는 구조입니다.
- 누가 내는지: 코덱을 만들어 파는 회사(브라우저·운영체제·기기 회사)가 제품 값으로 냅니다. 영상을 돈 받고 팔거나 틀어 주는 회사는 따로 냅니다.
- 우리 도구의 구조: 손님 브라우저가 손님 기기의 인코더로 영상을 만듭니다. 파일은 손님 기기에 저장됩니다. 우리 서버는 영상을 받지도 보내지도 않습니다. 소리는 넣지 않습니다.
- 그래서 지금 구조에서는 사이트가 낼 사용료 항목을 찾지 못했습니다.
- 불확실한 점: Via LA 안내에는 운영체제에 들어 있는 코덱을 최종 사용자가 "개인·소비자 용도로, 대가 없이" 쓸 권리까지만 포함된다고 적혀 있습니다. 돈을 받는 서비스 안에서 손님의 인코더를 쓰게 하는 것이 이 범위에 드는지는 안내에 답이 없습니다.
- 조건이 바뀌는 경우: 헤드 코치가 분석 영상을 만들어 돈을 받고 보내 주거나, 유료 강의 영상을 사이트에서 직접 틀어 주면 "영상 제공자" 쪽 조건을 봐야 합니다. Via LA 안내(2026-11-01 갱신)로는 12분 이하 영상 판매는 0달러입니다. 구독형 스트리밍은 가장 작은 등급도 10만 달러로 적혀 있습니다.
- 할 수 있는 선택: 지금 구조를 유지합니다. 유료 영상 스트리밍을 시작하기 전에 변호사에게 확인합니다. 영상은 유튜브 같은 외부 서비스에 올려 붙이는 방법도 있습니다(그쪽이 코덱을 처리합니다).

### 5순위. 사진과 사람 얼굴

- 사진 파일에 출처 정보가 들어 있지 않아 제가 확인할 수 없습니다.
- 헤드 코치가 확인할 것: 누가 찍었는지, 찍은 사람이 홈페이지 사용을 허락했는지, 사진 속 사람(앰배서더·강습생)이 홍보 사용에 동의했는지, `eagle-cloud.jpg`를 어디서 얻었는지.

---

## 3. 항목별 자세한 내용

### 3-1. 실행 도구 (라이브러리)

| 도구 | 코드에서 쓰는 곳 | 라이선스 | 해도 되는 것 | 지켜야 할 것 |
|---|---|---|---|---|
| onnxruntime-web 1.31.1 | `video/app.js` 1~2번째 줄. WebGPU, 안 되면 WASM | MIT (npm 등록 정보와 저장소 LICENSE로 확인) | 상업 사용, 수정, 재배포, 판매 | 복사본에 저작권 문구와 MIT 문구를 남깁니다. 저장소에 제3자 고지 파일(`ThirdPartyNotices.txt`)이 따로 있습니다. |
| @mediapipe/tasks-vision 1.4.0 | `video/app.js` 3번째 줄, 59번째 줄 | Apache-2.0 (npm 등록 정보, 패키지 안 LICENSE로 확인) | 상업 사용, 수정, 재배포 | 재배포할 때 라이선스 사본과 NOTICE 파일을 함께 둡니다. 이름·상표는 쓸 수 없습니다. |
| mediabunny 1.66.7 | `video/app.js` 1168번째 줄. "영상 저장"을 누를 때만 불러옴 | MPL-2.0 (npm 등록 정보, 저장소 LICENSE·설명서로 확인) | 상업·비공개 프로젝트 사용, 재배포 | 이 도구의 소스 파일을 고쳐서 배포하면 고친 파일을 MPL-2.0으로 공개합니다. 머리말을 지우지 않습니다. 우리 코드(`app.js`)는 공개 의무가 없습니다. |
| @playwright/test | `package.json`, `tests/` | Apache-2.0 | 개발용으로 자유롭게 사용 | 사이트에 실려 나가지 않습니다. 할 일 없음. |

### 3-2. 모델 파일 (가중치)

**(가) 사람·자전거 찾기 모델: EfficientDet-Lite0**

| 항목 | 내용 |
|---|---|
| 받는 곳 | 구글 저장소(`storage.googleapis.com/mediapipe-models/...`)에서 손님 브라우저가 직접 받음. 우리 저장소에는 없음 |
| 실행 도구 라이선스 | Apache-2.0 (MediaPipe) |
| 모델 파일 라이선스 | Apache-2.0. 구글 공식 문서가 연결한 모델 카드에 적혀 있음 |
| 학습 데이터 | COCO. 주석은 CC BY 4.0, 사진은 Flickr 약관 |
| 판단 | 권리자인 구글이 모델을 Apache-2.0으로 내놓았습니다. 유료 서비스에 쓸 수 있습니다. |
| 남은 점 | 우리가 받는 옛 주소 파일과 모델 카드의 파일이 같은 파일인지는 대조하지 않았습니다. 크기 표시는 둘 다 약 7.3MB로 거의 같습니다. |

**(나) 뼈대 모델: RTMPose 두 개**

출처 확인 결과:

| 우리 파일 | 크기 | 공식 묶음 파일 속 `end2end.onnx` | 결과 |
|---|---|---|---|
| `rtmpose-m-halpe26.onnx` | 55,685,444 | 크기 55,685,444, CRC32 `cde6427d` | 일치 |
| `rtmpose-l-384.onnx.part1` + `.part2` (이어 붙인 것) | 112,923,563 | 크기 112,923,563, CRC32 `511d4a76` | 일치 |

- 확인 방법: 공식 묶음 파일의 목록 정보만 읽어 비교했습니다. 파일을 내려받지는 않았습니다.
- 중간에 다른 곳(rtmlib, Hugging Face)을 거친 흔적은 없습니다. 인수인계 기록에 정확한 주소는 적혀 있지 않았습니다.
- 작은 모델의 SHA-256은 `26f3a19e…0bf2ecf` 입니다. mmpose 이슈 #3275에 다른 사람들이 적은 값과 같습니다.

라이선스를 둘로 나눠 보면:

| 구분 | 라이선스 | 상태 |
|---|---|---|
| 모델을 만든 코드 (MMPose, RTMPose) | Apache-2.0. 관리자가 상업 사용 가능이라고 답함(이슈 #2393) | 확인함. 단, 우리 사이트에는 이 코드가 들어 있지 않습니다. |
| 모델 파일 (가중치) | 표시 없음 | 저장소 LICENSE가 가중치에도 적용되는지 공식 설명이 없습니다. |
| 학습 데이터 7종 | 아래 표 | 일부는 상업 금지, 일부는 표시 없음 |

학습 데이터 7종 (RTMPose 설명서의 body7):

| 데이터 | 공식 조건 | 확인 상태 |
|---|---|---|
| MS COCO | 주석 CC BY 4.0. 사진은 Flickr 약관 | 확인함 |
| MPII | 연구용 공개. 상업 사용 금지라고 명시 | 확인함 |
| AI Challenger | 저장소에 라이선스 없음. 문의에 답 없음 | 확인함 (표시 없음을 확인) |
| CrowdPose | 저장소에 라이선스 없음 | 확인함 (표시 없음을 확인) |
| Halpe | 저장소에 라이선스 없음. 사진은 HICO-DET와 COCO에서 가져옴 | 확인함 (표시 없음을 확인) |
| PoseTrack18 | 공식 사이트 접속 안 됨 | 확인 못 함 |
| sub-JHMDB | 공식 사이트 접속 안 됨 | 확인 못 함 |

- "라이선스 표시 없음"은 "자유롭게 써도 됨"이 아닙니다. 허락을 받은 적이 없다는 뜻입니다.
- 데이터의 사용 조건이 그 데이터로 만든 모델 파일에까지 미치는지는 법적으로 정리된 답을 제가 확인하지 못했습니다. 변호사 확인 항목입니다.

### 3-3. 영상 코덱

| 항목 | 내용 | 확인 상태 |
|---|---|---|
| 우리 코드가 하는 일 | 영상 읽기는 브라우저의 `<video>`. 저장은 브라우저의 `VideoEncoder`(H.264). 코덱 프로그램을 우리가 싣지 않음 | 확인함 (코드) |
| H.264 코덱 제품 사용료 | 코덱을 만들어 파는 회사가 냄. 한 회사당 한 해 10만 개까지 0달러 | 확인함 (Via LA 안내) |
| 운영체제에 든 코덱 | 최종 사용자가 개인·소비자 용도로 대가 없이 쓰는 범위까지 포함 | 확인함 (Via LA 안내) |
| H.264 영상 판매·스트리밍 | 12분 이하 영상 판매는 0달러. 스트리밍 서비스는 등급별 요금 | 일부 확인 (계약서 원문은 못 봄) |
| "무료 인터넷 영상은 면제"라는 조건 | 지금 Via LA 안내에서는 찾지 못함 | 확인 못 함 |
| H.264 특허 만료 시점 | 안내에 없음 | 확인 못 함 |
| HEVC | 제품을 만드는 회사 대상. 한 해 10만 개까지 0달러. 이 프로그램은 2025년 12월 Access Advance로 넘어감 | 일부 확인 |
| HEVC 스트리밍 사업자용 묶음(VDP) | 따로 있음. 금액과 소규모 면제 기준은 계약서를 요청해야 알 수 있음 | 확인 못 함 |
| mp4 파일 형식 | 조사하지 않음 | 확인 못 함 |

- 코덱 항목은 특허 풀의 안내 페이지를 읽은 것입니다. 실제 기준은 계약서 원문입니다.

### 3-4. 폰트

| 항목 | 내용 |
|---|---|
| 쓰는 곳 | `src/head.html`, `video/index.html`. 구글 서버에서 불러옴 |
| 라이선스 | SIL Open Font License 1.1. 저작권 표시: Copyright 2014-2021 Adobe, Reserved Font Name 'Source' |
| 해도 되는 것 | 상업 사이트·인쇄물·영상에 사용, 우리 서버에 두고 쓰기 |
| 안 되는 것 | 폰트 파일만 따로 파는 것. 고친 폰트에 원래 이름을 쓰는 것 |
| 표시 | 구글에서 불러오는 동안은 의무 없음. 우리 서버에 두면 OFL 사본을 함께 둠 |
| 남은 점 | 구글에서 불러오면 방문자의 접속 정보가 구글 서버에 닿습니다. 구글의 공식 안내는 오늘 열리지 않아 확인하지 못했습니다. |

### 3-5. 바깥 서비스

| 서비스 | 쓰는 곳 | 내용 | 확인 상태 |
|---|---|---|---|
| jsDelivr | 도구 3개 내려받기 | 공식 소개글: 무료, 용량 제한 없음, 실서비스용. 버전을 고정해서 쓰고 있음(좋음) | 일부 확인 |
| 구글 모델 저장소 | EfficientDet 모델 내려받기 | 이용 조건·보장에 대한 문서를 찾지 못함 | 확인 못 함 |
| Google Fonts | 폰트 | 3-4 참고 | 일부 확인 |
| Google Apps Script | 신청서 전송, 현재 인원 표시 | 헤드 코치 계정의 것. 상업 사용 조건과 사용량 한도는 조사하지 않음 | 확인 못 함 |

### 3-6. 사진·로고 (헤드 코치 확인 필요)

| 파일 | 확인할 것 |
|---|---|
| `logo.png` (`video/logo.png` 포함) | 누가 만들었는지. 외주였다면 저작권을 넘겨받았는지 |
| `coach-waist.jpg`, `coach-air-jp.jpg`, `coach-mtb-flip.jpg`, `coach-racing-air-815.webp` | 찍은 사람의 사용 허락. 대회 공식 사진이면 주최 측 조건 |
| `amb-sinai.jpg`, `amb-sion.jpg` | 찍은 사람의 허락. 사진 속 사람(미성년자면 보호자)의 홍보 사용 동의 |
| `eagle-cloud.jpg` | 어디서 얻었는지(직접 촬영, 구매, AI 생성 등)와 그 조건 |

### 3-7. 저장소 안에서 더 찾아본 것

- 아이콘 묶음, 외부 CSS·JS 묶음, 저작권 머리말이 붙은 남의 코드는 없었습니다.
- 폰트 파일, 영상 파일, SVG 파일도 없었습니다.
- 바깥으로 나가는 주소는 위 표에 적은 것이 전부입니다.

---

## 4. 표시 의무를 지키는 법

**어디에 둘지**

1. 사이트 맨 아래에 "오픈소스 라이선스" 링크를 둡니다.
2. 링크는 새 페이지 하나(예: `licenses.html`)로 갑니다. 영상 분석 화면 아래에도 같은 링크를 둡니다.
3. 저장소 맨 위에 같은 내용의 `THIRD_PARTY_NOTICES.md` 파일을 둡니다.
4. 모델이나 도구 파일을 우리 서버에 두게 되면, 그 폴더에 해당 라이선스 전문 파일을 함께 둡니다.

**바로 쓸 수 있는 초안**

```
오픈소스 라이선스

이 사이트는 아래 오픈소스 소프트웨어와 모델을 사용합니다.

1. ONNX Runtime Web 1.31.1
   Copyright (c) Microsoft Corporation. MIT License.
   https://github.com/microsoft/onnxruntime

2. MediaPipe Tasks Vision 1.4.0
   Copyright The MediaPipe Authors. Apache License 2.0.
   https://github.com/google-ai-edge/mediapipe
   제3자 고지: 패키지의 NOTICE 파일
   https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/NOTICE

3. EfficientDet-Lite0 (MediaPipe Object Detector 모델)
   Google. Apache License 2.0. COCO 데이터로 학습.
   https://huggingface.co/litert-community/MediaPipe-ObjectDetector-EfficientDet-Lite0

4. Mediabunny 1.66.7
   Copyright (c) 2026-present, Vanilagy and contributors.
   Mozilla Public License 2.0. https://mozilla.org/MPL/2.0/
   소스 코드: https://github.com/Vanilagy/mediabunny

5. Noto Sans KR
   Copyright 2014-2021 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'.
   SIL Open Font License 1.1. https://scripts.sil.org/OFL

라이선스 전문
- MIT: https://github.com/microsoft/onnxruntime/blob/main/LICENSE
- Apache 2.0: https://www.apache.org/licenses/LICENSE-2.0
- MPL 2.0: https://mozilla.org/MPL/2.0/
- OFL 1.1: https://scripts.sil.org/OFL
```

- 2번의 "Copyright The MediaPipe Authors"는 제가 원문에서 확인한 문구가 아닙니다. 올리기 전에 패키지의 LICENSE·NOTICE에서 정확한 문구를 확인합니다.
- RTMPose를 계속 쓰는 동안에는 아래 줄을 더합니다. 이 줄을 넣는다고 유료 사용이 허용되는 것은 아닙니다.

```
6. RTMPose (MMPose)
   Copyright 2018-2020 Open-MMLab. 코드: Apache License 2.0.
   https://github.com/open-mmlab/mmpose
   모델 파일: OpenMMLab 공식 배포본(body7 학습, Halpe26 26점)
```

- Playwright는 사이트에 실리지 않으므로 적지 않아도 됩니다.
- 개인정보 안내에 한 줄을 더하는 것을 권합니다: "영상은 기기 안에서만 처리됩니다. 분석 도구와 글꼴은 외부 서버(jsDelivr, Google)에서 불러옵니다."

---

## 5. 대체 방법

### 뼈대 모델을 바꿀 때

| 방법 | 라이선스 (제가 확인한 것) | 좋은 점 | 나쁜 점 | 드는 일 (대략) |
|---|---|---|---|---|
| **MediaPipe Pose Landmarker** Full(9.4MB) / Heavy(30.7MB) | Apache-2.0. 구글 공식 문서가 연결한 모델 카드로 확인 | 권리자가 직접 Apache-2.0으로 공개. 이미 쓰는 MediaPipe 도구로 실행하므로 onnxruntime-web과 55·113MB 내려받기가 사라짐. 폰에서 가벼움 | 정확도 하락. 점이 33개지만 머리 꼭대기·목 점이 없음(지금은 26점에 있음) | 코드 안의 점 번호가 지금도 33점 방식이라 바꾸기 쉬운 편. 며칠 작업과 재시험(추정) |
| RTMPose 구조로 직접 학습 | 코드는 Apache-2.0 확인. 결과 모델의 권리는 쓰는 데이터에 따라 달라짐 | 헤드 코치 영상으로 가르치면 BMX 자세에 가장 잘 맞음 | 점 찍기와 학습에 시간·비용. 공개 데이터 없이 헤드 코치 영상만으로는 양이 부족할 수 있음 | 몇 주 이상(추정). 데이터 계획부터 변호사와 확인 |
| 허락 받기 | - | 지금 품질 유지 | 답이 올 가능성 낮음. 권리자가 여럿 | 문의 글·메일 작성. 기다림 |

**우리 기록에 남은 비교 수치 (인수인계 2026-12-08)**

| 모델 | 뼈대를 그린 장면 (160장면 중) |
|---|---|
| MediaPipe Pose Landmarker Full (예전 모델) | 87~88 |
| MediaPipe Pose Landmarker Heavy | 90 (더 느림) |
| RTMPose-m (지금 작은 모델) | 94 |

- 큰 모델(RTMPose-l)은 다른 영상 시험에서 134 → 161장면(180장면 중)으로 더 올랐습니다. 뒤집힌 자세에서 차이가 컸습니다.
- 즉 MediaPipe로 바꾸면 플립·가려진 장면에서 선이 빠지는 일이 지금보다 늘어납니다.
- "믿을 수 없는 장면은 선을 숨긴다"는 지금 원칙으로 어느 정도 가릴 수 있습니다. 바꾼 뒤 실제 영상으로 다시 재 봐야 합니다.

**추천하지 않는 것 / 확인 못 한 것**

- MoveNet: 점이 17개입니다. 모델 라이선스 원문을 오늘 읽지 못해 추천 목록에 넣지 않았습니다.
- Ultralytics YOLO: AGPL-3.0이라 유료 상품에는 유료 계약이 필요하다고 인수인계 기록에 있습니다. 오늘 다시 확인하지는 않았습니다.

### 그 밖의 항목

| 항목 | 대체 방법 |
|---|---|
| jsDelivr | 도구 파일을 우리 서버에 둡니다. 4번의 표시가 필요합니다. |
| 구글 모델 저장소 | 모델 파일(7MB)을 우리 서버에 둡니다. Apache-2.0 사본을 함께 둡니다. |
| Google Fonts | 폰트 파일을 우리 서버에 둡니다. OFL 사본을 함께 둡니다. |
| H.264 저장 | 지금 방식을 유지합니다. 서버에서 영상을 만들거나 유료로 틀어 주는 구조는 변호사 확인 뒤에 합니다. |

---

## 6. 확인하지 못한 항목 / 법률 전문가 확인이 필요한 항목

**제가 확인하지 못한 것**

| 항목 | 이유 |
|---|---|
| RTMPose 모델 파일의 라이선스 | 공식 문서에 표시가 없음 |
| PoseTrack18, sub-JHMDB 데이터 조건 | 공식 사이트 접속 안 됨 |
| AI Challenger, CrowdPose, Halpe 데이터 조건 | 표시 자체가 없음 |
| COCO-WholeBody 권리자 답변의 원문 | 제3자가 옮긴 글만 봄 |
| EfficientDet 옛 주소 파일과 모델 카드 파일이 같은지 | 대조하지 않음 |
| MediaPipe 모델들의 학습 데이터 설명(모델 카드 PDF) | 열어 보지 않음 |
| MediaPipe 웹 버전이 실제로 사용 통계를 구글에 보내는지 | NOTICE에 "보낸다, 이용자 동의는 개발자 책임"이라고 적혀 있음. 실제 전송은 재 보지 않음 |
| MoveNet 라이선스 | 공식 페이지를 읽지 못함 |
| jsDelivr 약관 원문 | 페이지가 열리지 않음 |
| Google Fonts 이용 안내·개인정보 안내 | 페이지가 열리지 않음 |
| Google Apps Script 상업 사용 조건·한도 | 조사하지 않음 |
| H.264·HEVC 계약서 원문, 특허 만료 시점, VDP 금액 | 요약 안내만 봄 |
| 사진·로고의 권리, 사진 속 사람의 동의 | 제가 확인할 수 없음 |

**법률 전문가에게 물어볼 것**

1. 상업 금지 데이터가 섞여 학습된 공개 모델 파일을, 한국에서 유료 서비스에 쓰고 손님 브라우저로 내려보내도 되는지.
2. 만든 사람의 "자유롭게 쓰라"는 한 줄 답이 허락으로 효력이 있는지.
3. 유료 서비스 안에서 손님 브라우저의 H.264 인코더를 쓰게 하는 것이 코덱 특허 계약상 문제가 없는지.
4. 앞으로 유료 강의 영상을 직접 틀어 주거나 분석 영상을 만들어 보내 줄 때 필요한 코덱 계약이 있는지.
5. MediaPipe 사용 통계와 Google Fonts 접속 정보에 대해 개인정보 처리방침에 적을 내용.
6. 강습생·앰배서더 사진과 강습생 영상의 동의서 양식.

---

## 7. 출처 목록 (모두 2026-12-15 확인)

**코드에서 확인한 버전**

- `video/app.js` 1~3, 59, 79, 1168번째 줄 / `video/index.html` 10~11번째 줄 / `src/head.html` 9번째 줄 / `package.json`, `package-lock.json`

**라이브러리**

- https://registry.npmjs.org/onnxruntime-web/1.31.1 (license: MIT)
- https://github.com/microsoft/onnxruntime/blob/main/LICENSE
- https://registry.npmjs.org/@mediapipe/tasks-vision/1.4.0 (license: Apache-2.0)
- https://github.com/google-ai-edge/mediapipe/blob/master/LICENSE
- https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/NOTICE
- https://registry.npmjs.org/mediabunny/1.66.7 (license: MPL-2.0)
- https://github.com/Vanilagy/mediabunny (LICENSE, README의 License 항목)
- https://registry.npmjs.org/@playwright/test/1.66.0 (license: Apache-2.0)
- https://github.com/microsoft/playwright/blob/main/LICENSE

**모델**

- https://developers.google.com/edge/mediapipe/solutions/vision/object_detector
- https://huggingface.co/litert-community/MediaPipe-ObjectDetector-EfficientDet-Lite0
- https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker
- https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Full
- https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Heavy
- https://github.com/open-mmlab/mmpose/blob/main/LICENSE
- https://github.com/open-mmlab/mmpose/blob/main/LICENSES.md
- https://github.com/open-mmlab/mmpose/blob/main/projects/rtmpose/README.md
- https://download.openmmlab.com/mmpose/v1/projects/rtmposev1/onnx_sdk/rtmpose-m_simcc-body7_pt-body7-halpe26_700e-256x192-4d3e73dd_20230605.zip (목록 정보만 읽음)
- https://download.openmmlab.com/mmpose/v1/projects/rtmposev1/onnx_sdk/rtmpose-l_simcc-body7_pt-body7-halpe26_700e-384x288-734182ce_20230605.zip (목록 정보만 읽음)
- https://github.com/open-mmlab/mmpose/issues/1437
- https://github.com/open-mmlab/mmpose/issues/2106
- https://github.com/open-mmlab/mmpose/issues/2393
- https://github.com/open-mmlab/mmpose/issues/3062
- https://github.com/open-mmlab/mmpose/issues/3275
- https://github.com/open-mmlab/mmpose/issues/3282
- https://github.com/Tau-J/rtmlib/issues/65

**학습 데이터**

- https://mmpose.readthedocs.io/en/latest/dataset_zoo/2d_body_keypoint.html
- https://cocodataset.org/#termsofuse (원문: https://github.com/cocodataset/cocodataset.github.io/blob/master/dataset/termsofuse.htm )
- https://www.mpi-inf.mpg.de/departments/computer-vision-and-machine-learning/software-and-datasets/mpii-human-pose-dataset/download
- https://github.com/AIChallenger/AI_Challenger_2017 (이슈 #54)
- https://github.com/jeffffffli/CrowdPose (예전 주소 Jeff-sjtu/CrowdPose)
- https://github.com/Fang-Haoshu/Halpe-FullBody
- https://github.com/jin-s13/COCO-WholeBody (비교용)
- https://posetrack.net/ , http://jhmdb.is.tue.mpg.de/ (접속 안 됨)

**영상 코덱**

- https://www.via-la.com/licensing-programs/avc-h-264/ (2026-11-01 갱신본)
- https://www.via-la.com/licensing-programs/hevc-vvc/
- https://accessadvance.com/licensing-programs/hevc-advance/
- https://accessadvance.com/licensing-programs/vdp-pool/ (검색 결과 요약만 봄)

**폰트·바깥 서비스**

- https://github.com/google/fonts/blob/main/ofl/notosanskr/OFL.txt
- https://github.com/google/fonts (README의 License 항목)
- https://github.com/jsdelivr/jsdelivr (README)
- https://www.jsdelivr.com/terms/acceptable-use-policy-jsdelivr-net (본문 안 열림)
- https://fonts.google.com/faq (본문 안 열림)

**우리 쪽 기록**

- `RUPPELL VIDEO SYSTEM\인수인계\00-공통.txt` (2026-12-08 모델 시험 기록)
- `RUPPELL VIDEO SYSTEM\인수인계\학습팀.txt` (2026-12-07 라이선스 주의 기록)
