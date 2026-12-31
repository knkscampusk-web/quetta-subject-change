// 과목 변경 신청 — 학생 페이지
//  1) 학번 입력 → Apps Script 웹 앱이 그 학번 전용 로그인 토큰 발급 (학번당 10분 20회, 전체 1분 300회 제한)
//  2) 과목 변경 프로젝트에 그 토큰으로 로그인 (창을 닫으면 로그아웃: 같이 쓰는 기기 대비)
//  3) 미리보기 v21 의 학생 화면(engine.js)을 그대로 그림. 읽기·쓰기 범위는 보안 규칙 v6 가 막음
//     (공개 설정·내 학생 정보·내 신청만 / 열린 기간·대상 학생만 신청 / 담임 승인 전에만 취소)
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInWithCustomToken, signOut, setPersistence, browserSessionPersistence, onAuthStateChanged }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig, tokenUrl } from "../config.js";
import { createEngine } from "./engine.js";
import { ENGINE_CSS } from "./engine-css.js";
import { createStore } from "./store.js";

const DEFAULTS = {
  introMsg: "지금 열린 신청 기간에 맞춰 신청할 수 있습니다. 과목에 따라 담임 선생님 승인을 거쳐 행정실에서 승인하면 디멤버에 반영되고 이 화면에 결과가 표시됩니다.",
  noticeMsg: "신청 즉시 반영되지 않습니다. 선생님 승인 후에도 처리에 시간이 더 걸릴 수 있습니다.\n수업 최소 1일 전까지 신청해 주세요.\n월요일 수업은 금요일 오전까지 신청해 주세요.\n선생님 승인 여부 등에 따라 확인이 더 늦어질 수 있습니다.",
  closedMsg: "지금은 과목 변경 신청 기간이 아닙니다. 신청 기간은 공지를 확인해 주세요.",
};
const SHELL = `
<main id="app"></main>
<div id="toast" role="status" aria-live="polite"></div>
<div id="helpPop" class="help-pop" role="tooltip" hidden></div>
<div id="dlg" hidden><div class="dlg-bg"><div class="dlg" role="alertdialog" aria-modal="true" aria-labelledby="dlgMsg">
  <div class="dlg-icon"><i data-lucide="triangle-alert"></i></div><p id="dlgMsg"></p>
  <div id="dlgDetail"></div>
  <label id="dlgCheckWrap" class="dlg-check" hidden><input type="checkbox" id="dlgCheck"><span id="dlgCheckLabel"></span></label>
  <div class="dlg-row"><button class="btn btn-ghost" id="dlgCancel">취소</button><button class="btn btn-primary" id="dlgOk">확인</button></div>
</div></div></div>`;

const $ = (id) => document.getElementById(id);
const SID_RE = /^[0-9A-Za-z_-]{1,20}$/;
// 학생 페이지 스위치 (행정실이 과목 변경 › 설정에서 바꿈, 보안 규칙 v7 도 같은 값을 확인)
const GATE_MSG = {
  view: "지금은 과목 변경 신청·취소를 잠시 멈췄습니다. 내 신청 현황은 볼 수 있어요.",
  closed: "지금은 과목 변경 신청 페이지를 점검하고 있습니다. 잠시 후 다시 들어와 주세요.",
};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
let store = null, engine = null;

// lucide 아이콘을 ShadowRoot 안에서 그림
const pascal = (n) => n.replace(/(^|-)(\w)/g, (_, __, c) => c.toUpperCase());
function iconsIn(root) {
  const L = window.lucide; if (!L?.createElement || !L.icons) return;
  root.querySelectorAll("i[data-lucide]").forEach((el) => {
    const name = el.getAttribute("data-lucide"); const node = L.icons[pascal(name)];
    if (!node) return;
    const svg = L.createElement(node);
    svg.setAttribute("class", `lucide lucide-${name} ${el.getAttribute("class") || ""}`.trim());
    for (const a of ["aria-hidden", "style"]) if (el.hasAttribute(a)) svg.setAttribute(a, el.getAttribute(a));
    if (!svg.hasAttribute("aria-hidden")) svg.setAttribute("aria-hidden", "true");
    el.replaceWith(svg);
  });
}

function loginMsg(text, tone = "err") {
  const m = $("loginMsg"); m.hidden = !text; m.className = `msg ${tone}`; m.textContent = text || "";
}
const ERR = {
  not_found: "학번을 찾을 수 없습니다. 학번을 다시 확인해 주세요. 계속 안 되면 행정실에 문의해 주세요.",
  busy: "잠시 후 다시 시도해 주세요. (짧은 시간에 너무 많이 시도했습니다)",
  bad_request: "학번은 숫자로 입력해 주세요.",
};

async function login(sid) {
  if (!tokenUrl) { loginMsg("과목 변경 신청 페이지를 준비하고 있습니다. 행정실 안내를 기다려 주세요.", "info"); return; }
  if (!SID_RE.test(sid)) { loginMsg(ERR.bad_request); return; }
  $("go").disabled = true; loginMsg(AUTO ? "시간표를 불러오는 중입니다…" : "", "info");
  try {
    const res = await fetch(`${tokenUrl}?action=token&sid=${encodeURIComponent(sid)}`);
    const body = await res.json();
    if (!body.ok) { loginMsg(ERR[body.error] || "지금은 들어갈 수 없습니다. 잠시 후 다시 시도해 주세요."); return; }
    await setPersistence(auth, browserSessionPersistence);
    await signInWithCustomToken(auth, body.token);
  } catch (e) {
    loginMsg("연결하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.");
  } finally {
    $("go").disabled = false;
  }
}

// 스위치 지켜보기: 닫기면 안내만, 다시 열리면 화면을 새로 그림
let gateNow = "", gateUnsub = null;
function watchGate(sid) {
  if (gateUnsub) return;
  gateUnsub = onSnapshot(doc(db, "sc_config", "public"), (snap) => {
    let set = {};
    try { set = JSON.parse(snap.data()?.json || "{}").settings || {}; } catch {}
    const g = ["open", "view", "closed"].includes(snap.data()?.gate) ? snap.data().gate : "open";
    const msg = set.gateMsg || GATE_MSG[g] || "";
    const was = gateNow; gateNow = g;
    $("gateBar").hidden = g !== "view"; $("gateBar").textContent = g === "view" ? msg : "";
    if (g === "closed") {
      $("login").hidden = true; $("main").hidden = false; $("who").hidden = false; $("whoText").textContent = `학번 ${sid}`;
      store?.close(); store = null; engine = null;
      $("host").innerHTML = ""; $("host").hidden = true; $("err").hidden = true; $("remote").hidden = true;
      $("closed").hidden = false; $("closedMsg").textContent = msg;
    } else if (was === "closed" || !store) {
      $("closed").hidden = true; $("host").hidden = false;
      open(sid);
    } else engine?.reload();
  }, () => { /* 공개 설정을 못 읽으면 기존 화면 그대로 */ if (!store) open(sid); });
}

async function open(sid) {
  $("login").hidden = true; $("main").hidden = false; $("who").hidden = false;
  $("whoText").textContent = `학번 ${sid}`;
  if (store) return;
  const showErr = (e) => { if (gateNow === "closed") return; $("err").hidden = false; $("err").textContent = e.message; };
  store = createStore(db, {
    defaults: DEFAULTS, who: auth.currentUser.uid, role: "student", sid, withRequests: true, onError: showErr,
    onRemoteChange: () => { if (engine) engine.reload(); },
    onConflict: () => { showErr(new Error("신청 상태가 그 사이 바뀌어 저장하지 않았습니다. 최신 상태로 다시 보여 드립니다.")); engine?.reload(); },
  });
  const mine = store;
  try {
    await Promise.all([store.ready, store.loadStudents()]);
  } catch (e) { if (store === mine) showErr(new Error(`정보를 읽지 못했습니다 (${e.code || e.message}).`)); return; }
  if (store !== mine) return;   // 불러오는 사이 '닫기'로 바뀜
  if (!store.studentInfo().count) { showErr(new Error("학생 정보를 찾을 수 없습니다. 행정실에 문의해 주세요.")); return; }
  // 다시 열릴 때마다 화면 자리를 새로 만듦 (이전 화면의 클릭 처리가 남지 않게)
  const host = document.createElement("div"); host.id = "host";
  $("host").replaceWith(host);
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `<style>${ENGINE_CSS}</style>${SHELL}`;
  engine = createEngine({
    root: shadow, role: "student", sid,
    readOnly: () => gateNow !== "open",   // 보기만: 신청 취소 버튼 숨김
    getData: () => store.getData(),
    saveData: (d) => { store.saveData(d); },
    emptyData: () => store.getData(),
    icons: () => iconsIn(shadow),
  });
}

$("loginForm").addEventListener("submit", (e) => { e.preventDefault(); login($("sid").value.trim()); });
// [나가기] 버튼은 없앰 (2026-12-31) — 학생은 그린티켓 메뉴에서 들어오고, 창을 닫으면 로그인도 끝남(세션 저장)
$("refresh").addEventListener("click", () => { $("remote").hidden = true; engine?.reload(); });

// 그린티켓 메뉴 링크에 ?sid=학번 이 붙어 오면 학번 입력 없이 바로 들어감 (2026-12-31)
//  학번 칸은 숨기고 '불러오는 중'만 보임 → 실패(학번 없음 등)하면 그때 학번 칸과 안내를 보여 줌
const q = new URLSearchParams(location.search).get("sid");
const AUTO = !!(q && SID_RE.test(q));
if (AUTO) { $("sid").value = q; $("loginForm").hidden = true; loginMsg("시간표를 불러오는 중입니다…", "info"); }
let autoTried = false, firstAuth = true;

onAuthStateChanged(auth, (u) => {
  const sid = u?.uid?.startsWith("st_") ? u.uid.slice(3) : "";
  const restored = firstAuth; firstAuth = false;
  // 창에 남아 있던 로그인이 링크의 학번과 다르면 로그아웃하고 새 학번으로 들어감 (학생이 직접 다른 학번을 넣은 경우는 그대로)
  if (sid && AUTO && restored && q !== sid) { signOut(auth); return; }
  if (sid) { watchGate(sid); return; }
  if (AUTO && !autoTried) {
    autoTried = true;
    login(q).then(() => { if (!auth.currentUser) $("loginForm").hidden = false; });
  }
});
