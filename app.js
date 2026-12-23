import { firebaseConfig } from "./firebase-config.example.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { initializeAuth, browserLocalPersistence, browserPopupRedirectResolver, indexedDBLocalPersistence, onAuthStateChanged, RecaptchaVerifier, signInWithPhoneNumber } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, addDoc, query, orderBy, onSnapshot, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-functions.js";

const app = initializeApp(firebaseConfig);
const firebaseConfigured = !firebaseConfig.apiKey.startsWith("YOUR_") &&
  !firebaseConfig.projectId.startsWith("YOUR_") &&
  !firebaseConfig.appId.startsWith("YOUR_");
const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence], popupRedirectResolver: browserPopupRedirectResolver });
auth.languageCode = "ar";
const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
const functions = getFunctions(app, "europe-west1");
const $ = (selector) => document.querySelector(selector);
const form = $("#request-form"), status = $("#form-status"), sos = $(".sos-button");
const dialog = $("#request-dialog"), dialogContent = $("#dialog-content");
let confirmation = null, verified = false, activeRequestId = null, stopMessages = null, stopRequest = null;
let recaptcha = null;

function message(text, isError = false) {
  status.textContent = text;
  status.dataset.kind = isError ? "error" :
    (/^(كن|مازال)/.test(text) ? "loading" : (/تأكد|وصل|تصيفط للميكانيكي/.test(text) ? "success" : "info"));
}
if (!firebaseConfigured) {
  $("#service-area").textContent = "نسخة معاينة فقط — ماشي خدمة طوارئ، والطلبات ما كتتوصلش.";
  $("#send-code").disabled = true;
  $("#send-code").textContent = "إرسال الرسائل غير مفعّل فالمعاينة";
  message("هاد الموقع غير للمعاينة. ما تصيفطش طلب مستعجل من هنا.", true);
}
function phoneE164() {
  const local = $("#phone").value.replace(/\D/g, "").replace(/^0/, "");
  if (!/^([5-7]\d{8})$/.test(local)) throw new Error("دخل رقم مغربي صحيح فيه 9 أرقام من بعد +212.");
  return `+212${local}`;
}
function setVerified(value) {
  verified = value;
  sos.disabled = !value || !firebaseConfigured;
  sos.querySelector("small").textContent = !firebaseConfigured ? "خدمة الطلبات مازال ما مفعّلاش" : value ? "الموقع غادي يتصيفط مع الطلب" : "خاصك تأكد رقمك اللول";
}
function showDialog(html) {
  dialogContent.innerHTML = html;
  if (!dialog.open) dialog.showModal();
}

document.querySelectorAll(".vehicle-option input").forEach((input) => input.addEventListener("change", () => {
  document.querySelectorAll(".vehicle-option").forEach((label) => label.classList.toggle("selected", label.contains(input) && input.checked));
}));
$("#send-code").addEventListener("click", async () => {
  try {
    const number = phoneE164();
    message("كنصيفطو كود التأكيد...");
    if (!recaptcha) recaptcha = new RecaptchaVerifier(auth, "recaptcha-container", { size: "invisible" });
    confirmation = await signInWithPhoneNumber(auth, number, recaptcha);
    $("#otp-row").classList.remove("hidden");
    message("الكود تصيفط. دخلو باش نأكدو الرقم.");
  } catch (error) {
    message(error.message || "ما قدرناش نصيفطو الكود. عاود المحاولة.", true);
    if (recaptcha) { await recaptcha.render().then((id) => grecaptcha.reset(id)).catch(() => {}); }
  }
});
$("#verify-code").addEventListener("click", async () => {
  try {
    if (!confirmation) throw new Error("صيفط الكود اللول.");
    await confirmation.confirm($("#otp").value.trim());
    setVerified(true);
    message("رقمك تأكد. دابا تقدر تصيفط طلب النجدة.");
  } catch (error) {
    message(error.message || "الكود ماشي صحيح، عاود جرب.", true);
  }
});
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!verified || !auth.currentUser) { message("أكد رقمك اللول باش تصيفط الطلب.", true); return; }
  const vehicle = document.querySelector('input[name="vehicle"]:checked')?.value;
  if (!vehicle) { message("ختار موطور ولا طوموبيل.", true); return; }
  if (!navigator.geolocation) { message("هاد الجهاز ما كيدعمش تحديد الموقع.", true); return; }
  sos.disabled = true;
  message("كنحددو البلاصة ديالك...");
  navigator.geolocation.getCurrentPosition(async (position) => {
    try {
      const { latitude, longitude, accuracy } = position.coords;
      const center = { lat: 31.9616, lng: -6.5711 };
      const distance = haversineKm(latitude, longitude, center.lat, center.lng);
      if (distance > 100) throw new Error("الخدمة غير ف أزيلال والنواحي. باين بلي البلاصة ديالك بعيدة على التغطية.");
      const requestRef = await addDoc(collection(db, "requests"), {
        customerUid: auth.currentUser.uid,
        customerPhone: auth.currentUser.phoneNumber,
        vehicle,
        location: { lat: latitude, lng: longitude, accuracy: Math.round(accuracy) },
        locationLabel: "بلاصة الزبون",
        status: "pending",
        price: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      activeRequestId = requestRef.id;
      localStorage.setItem("sos-azilal-active", activeRequestId);
      openRequest(activeRequestId);
      message("الطلب تصيفط للميكانيكي.");
    } catch (error) {
      message(error.message || "ما قدرناش نصيفطو الطلب. جرب عاود.", true);
      sos.disabled = false;
    }
  }, (error) => {
    const reason = error.code === 1 ? "خاصك تسمح للموقع باش نعرفو فين نلقاو بعضياتنا." : "ما قدرناش نجيبو الموقع. تأكد من GPS وعاود.";
    message(reason, true);
    sos.disabled = false;
  }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
});
function haversineKm(lat1, lon1, lat2, lon2) {
  const radians = (n) => n * Math.PI / 180;
  const dLat = radians(lat2 - lat1), dLon = radians(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
const statusNames = {
  pending: "الطلب وصل للميكانيكي", chatting: "كتواصلو دابا", agreed_by_mechanic: "الميكانيكي عطاك الثمن",
  confirmed_by_client: "أكدتي البداية", in_progress: "الخدمة بدات", completed: "الخدمة سالات",
  failed: "ما تيسراتش الخدمة", disputed: "الطلب فالمراجعة", cancelled: "الطلب تلغى"
};
function openRequest(id) {
  activeRequestId = id;
  showDialog(`<button class="dialog-close" aria-label="سد">×</button><div class="status-line" id="request-status-line" role="status" aria-live="polite"><span class="status-dot" aria-hidden="true"></span><span id="request-status">كنجيبو معلومات الطلب...</span></div><div class="request-meta" id="request-meta"></div><div class="chat-log" id="chat-log" aria-live="polite"></div><form class="chat-form" id="chat-form"><input id="chat-input" maxlength="1200" autocomplete="off" placeholder="كتب للميكانيكي..." aria-label="رسالة للميكانيكي" /><button type="submit">صيفط</button></form><div id="deal-action"></div>`);
  dialog.querySelector(".dialog-close").addEventListener("click", closeDialog);
  if (stopMessages) stopMessages();
  if (stopRequest) stopRequest();
  stopRequest = onSnapshot(doc(db, "requests", id), { includeMetadataChanges: true }, (snap) => {
    if (!snap.exists() || snap.data().customerUid !== auth.currentUser?.uid) { showDialog("<h3>ما لقيناش الطلب</h3><p>تأكد بلي داخل بنفس رقم التيليفون اللي صيفطتي منو الطلب.</p>"); return; }
    const request = snap.data();
    $("#request-status-line").dataset.status = request.status;
    $("#request-status").textContent = snap.metadata.hasPendingWrites
      ? "الطلب باقي كيتسنى الشبكة — مازال ما وصلش للميكانيكي"
      : (statusNames[request.status] || "الطلب ديالك");
    $("#request-meta").innerHTML = `<span> ${request.vehicle === "car" ? "طوموبيل" : "موطور"}</span><div class="price-line">${request.price ? `الثمن المتافق عليه: ${escapeHtml(String(request.price))} درهم` : "مازال ما تحددش الثمن"}</div><div class="track-placeholder">الموقع تسجل عند الميكانيكي · التتبع المباشر غادي يزيد فمرحلة جاية.</div>`;
    const actions = $("#deal-action");
    if (request.status === "agreed_by_mechanic") {
      actions.innerHTML = `<button class="dialog-action" id="confirm-deal">موافق، بدا الخدمة</button>`;
      $("#confirm-deal").addEventListener("click", async () => {
        try { await httpsCallable(functions, "transitionRequest")({ requestId: id, nextStatus: "confirmed_by_client" }); }
        catch (error) { message(error.message || "ما قدرناش نأكدوا البداية.", true); }
      });
    } else actions.innerHTML = "";
  }, (error) => message(error.message, true));
  stopMessages = onSnapshot(query(collection(db, "requests", id, "messages"), orderBy("createdAt", "asc")), (snap) => {
    const log = $("#chat-log");
    if (!log) return;
    log.innerHTML = snap.docs.map((messageDoc) => {
      const item = messageDoc.data();
      const mine = item.senderUid === auth.currentUser?.uid;
      return `<div class="chat-message${mine ? " mine" : ""}">${escapeHtml(item.text)}<small>${mine ? "نتا" : "الميكانيكي"}${item.createdAt?.toDate ? ` · ${escapeHtml(item.createdAt.toDate().toLocaleTimeString("ar-MA", { hour: "2-digit", minute: "2-digit" }))}` : ""}</small></div>`;
    }).join("");
    log.scrollTop = log.scrollHeight;
  }, (error) => message(error.message, true));
  $("#chat-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const input = $("#chat-input"), text = input.value.trim();
    if (!text) return;
    input.disabled = true;
    try {
      await addDoc(collection(db, "requests", id, "messages"), { senderUid: auth.currentUser.uid, text, createdAt: serverTimestamp(), type: "text" });
      input.value = "";
    } catch (error) { message(error.message || "ما تصيفطاتش الرسالة، حاول عاود.", true); }
    finally { input.disabled = false; input.focus(); }
  });
}
function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}
function closeDialog() {
  if (stopMessages) stopMessages();
  if (stopRequest) stopRequest();
  stopMessages = stopRequest = null;
  dialog.close();
}
dialog.querySelector(".dialog-close").addEventListener("click", closeDialog);
const oldRequest = localStorage.getItem("sos-azilal-active");
if (oldRequest && auth.currentUser) openRequest(oldRequest);
onAuthStateChanged(auth, (user) => {
  if (!firebaseConfigured) { setVerified(false); return; }
  if (user?.phoneNumber) {
    setVerified(true);
    message(navigator.onLine ? "رقمك تأكد. تقدر تصيفط طلب النجدة." : "نتي بلا شبكة. رجع الاتصال باش تصيفط طلب جديد.", !navigator.onLine);
    const savedId = localStorage.getItem("sos-azilal-active");
    if (savedId && !dialog.open) openRequest(savedId);
  } else setVerified(false);
});
window.addEventListener("online", () => message("رجعات الشبكة. الطلبات والرسائل اللي ف الانتظار غادي يتزامنو."));
window.addEventListener("offline", () => message("ما كايناش الشبكة. الطلب الجديد ما غاديش يوصل حتى ترجع الشبكة؛ الرسائل والطلبات اللي تسجلو قبل غادي يبقاو ف الانتظار.", true));
