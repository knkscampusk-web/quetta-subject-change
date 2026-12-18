// 과목 변경 신청 — 학생 페이지 연결값
//  · firebase: 과목 변경 전용 프로젝트(quetta-subject-change)의 웹 앱 설정. 비밀 키 아님 (API 키는 HTTP 리퍼러 제한으로 보호)
//  · tokenUrl: 과목변경 Apps Script 를 '웹 앱'으로 배포한 주소 (…/exec). 학번 → 로그인 토큰 발급
//    비어 있으면 로그인 화면에 '준비 중' 안내가 나옴
export const firebaseConfig = {
  apiKey: "AIzaSyCPXJwBQ-hVksCF5IvX94YMN1bibzbP5bc",
  authDomain: "quetta-subject-change.firebaseapp.com",
  projectId: "quetta-subject-change",
  storageBucket: "quetta-subject-change.firebasestorage.app",
  messagingSenderId: "10703872825",
  appId: "1:10703872825:web:f1dd28f38af1b29d1d3ee8",
};
export const tokenUrl = "https://script.google.com/macros/s/AKfycbxtl9_8xjeZLXZyqgJZih1pF5Qe6kUeL3hjf8cGAfxVc7rlD_3TSWMQnJs2ADenXYlphA/exec";
