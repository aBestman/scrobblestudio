// Quick look at one page of Wrapped while building (localhost only). Open top2000.html?list=you on phone size, then:
//   await (await import("./tools/slide.js")).go(3)          3: the page after the covers (0: the names, 1: the calendar)
// Nothing is sent to Spotify but questions, no sound, and what's kept on the device isn't touched. Returns the page and any errors.
// The complete check before a release is tools/smoke.js.
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
export const errors = [];
let ready = false;
function safe(tempo) {
  if (ready) return;
  ready = true;
  if (location.hostname !== "localhost") throw new Error("localhost only");
  const ask = window.fetch, kept = Storage.prototype.getItem;
  window.fetch = (url, o = {}) => (/spotify/.test(url) && o.method && o.method !== "GET" && !/token/.test(url) ? Promise.resolve(new Response(null, { status: 204 })) : ask(url, o));
  Storage.prototype.getItem = function (k) { return k === "t2k-tempo" ? String(tempo) : k === "t2k-tempos" ? "{}" : k === "t2k-story-sound" ? "0" : kept.call(this, k); };
  addEventListener("error", (e) => errors.push(e.message));
  addEventListener("unhandledrejection", (e) => errors.push(String(e.reason)));
  for (const t of ["pointermove", "pointerleave"]) addEventListener(t, (e) => { if (e.isTrusted && e.pointerType === "mouse") e.stopPropagation(); }, true);      // the real mouse stays out of it
}
export async function go(n, { tempo = 10, rest = 1500 } = {}) {
  safe(tempo);
  for (let i = 0; i < 50 && !document.querySelector("[data-list=story]"); i++) await wait(100);
  if (!document.querySelector("#leaves")) { await wait(800); document.querySelector("[data-list=story]").click(); }
  for (let i = 0; i < 50 && !document.querySelector(".leaf"); i++) await wait(100);
  await wait(300);
  const box = document.querySelector("#leaves");
  box.scrollTop = document.querySelectorAll(".leaf")[n].offsetTop;
  await wait(500);
  if (document.querySelector(".stage") && n >= 2) for (let i = 0; i < 150 && (!document.querySelector(".wall button") || document.querySelector(".wall.busy")); i++) await wait(100);
  await wait(rest);
  return { page: document.querySelector(".leaf.in")?.className, errors };
}
export async function touch(i) {                               // a finger on cover i
  const b = document.querySelectorAll(".wall button")[i], r = b.getBoundingClientRect(), o = { bubbles: true, pointerType: "touch", pointerId: 4, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 };
  b.dispatchEvent(new PointerEvent("pointerdown", o)); b.dispatchEvent(new PointerEvent("pointerup", o));
  await wait(400);
  return document.querySelector(".which").textContent;
}
