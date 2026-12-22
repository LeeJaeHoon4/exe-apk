// PC 앱의 폰으로 보내기 QR만 허용한다: 내부망 IP, 포트, 32자리 토큰
const PATTERN =
  /^http:\/\/(10\.\d{1,3}|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}:\d{2,5}\/sync\/[0-9a-f]{32}$/

export function isSyncAddress(text) {
  return PATTERN.test(text)
}
