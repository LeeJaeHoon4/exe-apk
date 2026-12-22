# 업무 메모 (exe + apk)

PC에서 업무 메모를 정리하고, 같은 와이파이에서 폰으로 옮겨 보는 앱입니다. 외부 서버를 쓰지 않습니다.
메모는 PC에서만 고치고, 폰은 보기 전용입니다.

- [설계서](docs/design.md)
- [Figma 화면 설계서](https://www.figma.com/design/yepJO4IiIlEDmrs40PS4JW/exe-apk)

## 다운로드

[Releases](https://github.com/LeeJaeHoon4/exe-apk/releases)에서 PC용 `exe`와 안드로이드용 `apk`를 받습니다.
`main`에 코드를 푸시하면 GitHub Actions가 새로 빌드해서 올립니다.

고정 서명 키를 등록하기 전까지 apk는 빌드할 때마다 서명이 달라집니다. 새 apk가 설치되지 않으면 기존 앱을 지우고 설치한 뒤 PC에서 메모를 다시 보내세요.

## PC 앱

- 메모 작성, 수정, 삭제, 복사와 검색
- 단축키: `Ctrl+F` 검색, `Ctrl+N` 새 메모, `Ctrl+S` 저장, `Ctrl+L` 잠금
- 5분 동안 쓰지 않거나 Windows를 잠그면 앱도 잠깁니다. 작성 중이던 내용은 암호화해서 보관합니다.

메모는 `%APPDATA%\WorkNotes\vault\notes.wnotes`에 암호화해서 저장합니다(scrypt, AES-256-GCM).
직전 파일 5개는 같은 폴더의 `backups`에 남습니다. 마스터 비밀번호를 잊으면 복구할 수 없습니다.

**상태 점검**은 폰 연결을 시험하는 화면입니다. 이 화면이 열려 있는 동안만 폰의 접속을 받고, 메모는 보내지 않습니다.

## 폰 앱

1. PC 앱에서 **폰으로 보내기**를 누릅니다.
2. 폰 앱에서 **메모 가져오기**를 눌러 QR을 찍습니다. PC와 폰이 같은 와이파이에 있어야 합니다.
3. PC에서 만든 마스터 비밀번호로 엽니다.

메모는 암호화된 상태로 전달되고 폰에도 그대로 저장됩니다. PC는 보내기 화면이 열려 있는 동안만 접속을 받고, 폰이 받으면 닫습니다.
와이파이가 막혀 있으면 PC에서 **파일로 내보내기**를 쓰고, 폰에서 **파일에서 가져오기**로 엽니다.

## 실행

```bash
npm install
npm start        # 개발 실행
npm test         # 단위 테스트
npm run test:e2e # 앱을 띄워 전체 흐름 테스트
npm run test:sync # PC와 폰 앱을 함께 띄워 동기화 테스트 (크롬 필요, mobile에서 먼저 npm run build)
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
