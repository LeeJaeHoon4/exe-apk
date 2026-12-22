# 업무 메모 (exe + apk)

PC에서 업무 메모를 정리하고, 같은 와이파이에서 폰으로 옮겨 보는 앱입니다. 외부 서버를 쓰지 않습니다.
지금은 상태 점검 화면만 있습니다.

- [설계서](docs/design.md)
- [Figma 화면 설계서](https://www.figma.com/design/yepJO4IiIlEDmrs40PS4JW/exe-apk)

## 다운로드

[Releases](https://github.com/LeeJaeHoon4/exe-apk/releases)에서 PC용 `exe`와 안드로이드용 `apk`를 받습니다.
`main`에 코드를 푸시하면 GitHub Actions가 새로 빌드해서 올립니다.

지금 apk는 빌드할 때마다 서명이 달라집니다. 새 apk가 설치되지 않으면 기존 앱을 지우고 설치하세요.

## 점검 항목

- PC 앱 실행
- PC 저장
- 연결 준비: 폰이 접속할 작은 서버를 열 수 있는지
- 폰 연결: 폰 앱이나 폰 카메라로 QR을 찍으면 표시됩니다

서버는 앱이 켜져 있는 동안만 열리고, QR에 든 임의의 주소에만 응답합니다. 메모 데이터는 주고받지 않습니다.

## 실행

```bash
npm install
npm start        # 개발 실행
npm test         # 테스트
npm run dist     # dist 폴더에 exe 생성
```

폰 앱은 `mobile` 폴더에 있습니다. Node.js 24와 Android Studio가 필요합니다.

```bash
cd mobile
npm install
npm run sync
npx cap open android
```

## 폰이 연결되지 않을 때

1. PC와 폰이 같은 와이파이인지 확인합니다.
2. Windows 방화벽 알림이 떴다면 허용했는지 확인합니다.
3. 네트워크 선택이 보이면 다른 항목으로 바꿔 봅니다.
4. 그래도 안 되면 와이파이가 기기 간 통신을 막는 것일 수 있습니다.

## 다음 단계

1. PC 앱: 메모 작성, 검색, 암호화 저장
2. 폰 앱(apk): 메모 가져오기, 검색, 보기
3. 같은 와이파이에서 동기화
