# GraphDraw

스프레드시트 데이터를 GraphPad Prism 스타일 그래프로 그리고 추세선(회귀)을 피팅하는 웹앱입니다.
이후 Tauri로 감싸 데스크톱 앱으로 전환할 수 있도록 **엔진 / API / UI** 를 분리했습니다.

**▶ Live demo: https://sbtimlee-git.github.io/graphdraw/** (설치·서버 불필요, 첫 접속 시 Python 엔진 로딩 10~30초)

### 두 가지 실행 엔진 (같은 Python 코드)
| 모드 | 빌드 | 동작 |
|---|---|---|
| `http` (기본) | `npm run dev` | React → FastAPI → `graphdraw_core` |
| `pyodide` | `VITE_ENGINE=pyodide` | 브라우저 안에서 Pyodide(WebAssembly)로 `graphdraw_core` 실행 → GitHub Pages 정적 호스팅 |

배포: `./scripts/deploy-pages.sh` (gh-pages 브랜치로 푸시)

```
backend/
  graphdraw_core/   ← 순수 Python 분석 엔진 (UI 무관, 웹·데스크톱 공통)
    models.py       모델 정의 + 초기값 자동 추정 (Linear, Poly2/3, 4PL, Exp, Decay, MM)
    fitting.py      curve_fit 래퍼: 파라미터 ± SE, 95% CI, R², Sy.x, 신뢰/예측대
    data.py         CSV/TSV/XLSX 읽기, 반복값 mean/SD/SEM, log10 변환
    analysis.py     XY 파이프라인 (반복값 → 요약 → 피팅)
    plotting.py     Prism 테마 matplotlib 내보내기 (PNG/SVG/PDF)
  api/main.py       FastAPI (계산 코드 없음, core 호출만)
  tests/            pytest
frontend/           React + TypeScript + Vite + Plotly
  src/project.ts    프로젝트 JSON 형식 (저장/열기, 웹·데스크톱 공통)
  src/components/   DataGrid, GraphView, ResultsTable
```

## 실행

```bash
# 백엔드
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn api.main:app --port 8000
.venv/bin/pytest -q            # 테스트

# 프론트엔드 (다른 터미널)
cd frontend
npm install
npm run dev                    # http://localhost:5173 (/api 는 8000으로 프록시)
```

## 사용법
1. **Import CSV/XLSX** 또는 Excel에서 복사해 셀에 붙여넣기
2. 헤더의 `X` 버튼으로 X열 지정, role 칸의 **시리즈 이름이 같은 열 = 반복값**
   (`Drug_1`, `Drug_2` … 는 자동으로 묶임)
3. 모델 선택 → 데이터 수정 시 자동 재계산
4. 셀 **우클릭 = 값 제외/포함** (Prism의 exclude)
5. PNG/SVG/PDF(300 dpi, SVG 텍스트 편집 가능), Results CSV, 프로젝트 JSON 저장

## 로드맵
- v0.2: 축 범위/로그축/스타일 패널, 잔차 플롯
- v0.3: Column/Grouped 테이블, t-test·ANOVA, 유의성 표시
- v0.4: 모델 비교 (F-test/AICc), 사용자 정의 수식
- Desktop: Tauri + PyInstaller sidecar (`VITE_API_BASE` 를 로컬 sidecar 주소로)
