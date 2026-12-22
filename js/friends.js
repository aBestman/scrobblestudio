// Friends2000 page: your own Top 2000 from the vote lists of the friends you tick (engine-friends.js).
// Top: groups of friends; tick who counts (members and others). The list adds up every vote of the ticked people
// over all years (one vote per person per year), or over the years you pick with the year chips. Row colours and
// arrows show what the most recent year changed. A coloured circle per voter (with how many years they picked it),
// the usual T2K chip (tap: the song on the Top 2000 page), cards with tidbits, a Spotify button, and per voter:
// average song age, voting profile, taste twins, decades.
// Almost everything can be tapped to filter or find songs in the list: a voter's circle or name (their votes), a
// card (those songs / that song), a twin pair (songs both picked), a decade bar, a part of a voting profile.
// "Share with friends" makes an encrypted copy of the list for the separate share page (share/, see share/share.js).
// Address: #friends. Uses helpers from app.js ($, $$, esc, fmt, css, toast, onHold, openDive, t2kChip).
const fr = { state: null, data: null, years: null, chart: null, filter: null, showAll: false };   // years: null = all
// A vote counts against the Top 2000 of its own year (or the latest one while that isn't out yet), compared with the
// edition before that (see edIndex in engine-friends.js).
const TREND = {
  rising: ["#1a9e48", "Rising", "Climbed 25+ places in the Top 2000 of the vote's year"],
  steady: ["#9a9aa2", "Steady", "In the Top 2000 of the vote's year, within 25 places of the edition before"],
  dipping: ["#d51007", "Dipping", "Dropped 25+ places in the Top 2000 of the vote's year"],
  fresh: ["#2f6fdf", "Fresh", "Entered (or returned to) the Top 2000 in the vote's year"],
  dropped: ["#e8a317", "Dropped out", "Was in the Top 2000 before, not in the edition of the vote's year"],
  outside: ["#8e44ad", "Never in it", "Not in any Top 2000 up to the vote's year"],
};
const SHOW = 200;                                        // rows drawn at first (all years can be 800+ songs)

const frPerson = (name) => fr.state.people.find((p) => p.name === name) || { name, initials: name.slice(0, 2), color: "#888" };
// A voter's circle (tap: their votes); n > 1 shows a small count (years they picked this song), ring = free choice.
function dot(name, { n = 0, free = false, tip = "" } = {}) {
  const p = frPerson(name), me = fr.filter?.people?.includes(name) ? " me" : "";
  return `<span class="fr-dot${free ? " free" : ""}${me}" style="--c:${p.color}" data-person="${esc(name)}" title="${esc(tip || name)} · tap: their votes">${esc(p.initials)}${n > 1 ? `<sup>${n}</sup>` : ""}</span>`;
}
const voterDots = (voters) => voters.map((x) => dot(x.name, { n: x.years.length, free: x.free,
  tip: `${x.name}: ${x.years.join(", ")}${x.free ? " (free choice)" : ""}` })).join("");
const activeGroup = () => fr.state.groups.find((g) => g.id === fr.state.active) || fr.state.groups[0];
// 2019–2022 when there are no gaps; with gaps and more than 3: "2018–2026 (8 years)"; else listed.
const yearsText = (ys) => (ys.length > 2 && ys[ys.length - 1] - ys[0] === ys.length - 1 ? `${ys[0]}–${ys[ys.length - 1]}`
  : ys.length > 3 ? `${ys[0]}–${ys[ys.length - 1]} (${ys.length} years)` : ys.join(", "));

async function loadFriends() {
  // A newer published vote file opens by itself when its key is remembered (Settings → vote lists); the shares
  // kept up to date here are then remade too (frAutoShares, after the list is drawn).
  const auto = await api("/api/votes/auto").catch(() => ({}));
  if (auto.updated) toast("Vote lists updated to the newest version.", 5000);
  try {
    fr.state = await api("/api/friends/state");
  } catch (e) { $("#frGroups").innerHTML = `<p class="hint">${esc(e.message)}</p>`; return; }
  if (!fr.state.loaded) {
    $("#frGroups").innerHTML = `<h2>Friends2000</h2><p class="hint">No vote lists on this device yet. Load them in
      <a href="settings.html#votes">Settings → Top 2000 vote lists</a> with the password, then come back.</p>`;
    $("#frBody").hidden = true;
    return;
  }
  $("#frBody").hidden = false;
  drawGroups();
  await frList();
  frAutoShares();
}
window.loadFriends = loadFriends;
// From other pages (e.g. a friend's circle on the Top 2000 page): open Friends2000 on that person's votes.
window.openFriendsFor = (name) => { fr.pending = name; location.hash = "#friends"; };

// ---------------------------------------------------------------- groups and people
function drawGroups() {
  const st = fr.state, g = activeGroup();
  const pill = (p, member) => {
    const on = g.checked.includes(p.name);
    return `<span class="fr-pill${on ? " on" : ""}">
      <label title="${on ? "Counts in the list" : "Doesn't count"} · vote lists: ${p.years.join(", ")}"><input type="checkbox" data-check="${esc(p.name)}"${on ? " checked" : ""}>
        ${dot(p.name)} ${esc(p.name)} <small>${p.years.length}×</small></label>
      ${g.fixed ? "" : member ? `<button type="button" class="link-btn" data-member="${esc(p.name)}" data-on="0" title="Remove from ${esc(g.name)}">×</button>`
        : `<button type="button" class="link-btn" data-member="${esc(p.name)}" data-on="1" title="Add to ${esc(g.name)}">+</button>`}</span>`;
  };
  const members = st.people.filter((p) => g.members.includes(p.name)), others = st.people.filter((p) => !g.members.includes(p.name));
  $("#frGroups").innerHTML = `
    <div class="fr-grouprow">
      ${st.groups.map((x) => `<button type="button" class="chip${x.id === g.id ? " active" : ""}" data-group="${x.id}">${esc(x.name)}</button>`).join("")}
      <button type="button" class="chip fr-newgroup" data-act="add">+ New group</button>
      ${g.fixed ? "" : `<span class="fr-gactions"><button type="button" class="link-btn" data-act="rename">rename</button><button type="button" class="link-btn" data-act="delete">delete group</button></span>`}
    </div>
    <div class="fr-peoplehead"><b>${g.fixed ? "Everyone with a vote list" : `In ${esc(g.name)}`}</b>
      <span class="hint">${g.checked.filter((n) => g.members.includes(n)).length} of ${members.length} ticked</span>
      <button type="button" class="link-btn" data-all="1">tick all</button><button type="button" class="link-btn" data-all="0">untick all</button></div>
    <div class="fr-pills">${members.map((p) => pill(p, true)).join("") || `<span class="hint">Nobody yet: add people with + below.</span>`}</div>
    ${others.length ? `<div class="fr-peoplehead"><b>Others</b><span class="hint">tick to count them too, + to add them to ${esc(g.name)}</span></div>
      <div class="fr-pills others">${others.map((p) => pill(p, false)).join("")}</div>` : ""}`;
}
async function groupDo(body) {
  try { fr.state = { loaded: true, ...(await api("/api/friends/group", { method: "POST", body: JSON.stringify(body) })) }; }
  catch (e) { toast(e.message, 6000); return; }
  drawGroups();
  await frList();
}
$("#frGroups").addEventListener("change", (e) => {
  const c = e.target.closest("[data-check]");
  if (c) groupDo({ do: "check", id: activeGroup().id, person: c.dataset.check, on: c.checked });
});
$("#frGroups").addEventListener("click", (e) => {
  if (e.target.closest(".fr-pill label")) return;          // the tick box itself (circle inside the label: no filter)
  const b = e.target.closest("button");
  if (!b) return;
  const g = activeGroup();
  if (b.dataset.group) { fr.years = null; fr.filter = null; groupDo({ do: "select", id: b.dataset.group }); }
  else if (b.dataset.member) groupDo({ do: "member", id: g.id, person: b.dataset.member, on: b.dataset.on === "1" });
  else if (b.dataset.all) groupDo({ do: "checkAll", id: g.id, scope: "members", on: b.dataset.all === "1" });
  else if (b.dataset.act === "add") { const name = prompt("Name of the new group (e.g. Playboys):"); if (name) { fr.years = null; fr.filter = null; groupDo({ do: "add", name }); } }
  else if (b.dataset.act === "rename") { const name = prompt("New name:", g.name); if (name) groupDo({ do: "rename", id: g.id, name }); }
  else if (b.dataset.act === "delete" && confirm(`Delete the group "${g.name}"? (The people and their vote lists stay.)`)) { fr.filter = null; groupDo({ do: "delete", id: g.id }); }
});

// ---------------------------------------------------------------- years (all by default; tap chips to narrow down)
function drawYears(d) {
  const picked = (y) => !d.all && d.years.includes(y);
  $("#frYears").innerHTML = `<button type="button" class="chip${d.all ? " active" : ""}" data-years="all">All years</button>`
    + d.available.map((y) => `<button type="button" class="chip${picked(y) ? " active" : ""}" data-year="${y}">${y}</button>`).join("");
}
$("#frYears").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const d = fr.data;
  if (b.dataset.years === "all") fr.years = null;
  else {
    const y = Number(b.dataset.year);
    const cur = new Set(d.all ? [] : d.years);
    if (cur.has(y)) cur.delete(y); else cur.add(y);
    fr.years = cur.size && cur.size < d.available.length ? [...cur].sort() : null;
  }
  frList();
});

// ---------------------------------------------------------------- filters: which rows of the list are shown
// { label, test(row), people: [names highlighted] }. One at a time; tapping the same thing again clears it.
const FILTERS = {
  person: (n) => ({ key: "p:" + n, label: `${n}'s votes`, people: [n], test: (r) => r.voters.some((x) => x.name === n) }),
  pair: (a, b) => ({ key: `2:${a}|${b}`, label: `picked by both ${a} and ${b}`, people: [a, b],
    test: (r) => r.voters.some((x) => x.name === a) && r.voters.some((x) => x.name === b) }),
  decade: (dec) => ({ key: "d:" + dec, label: `released in the ${dec}s`, test: (r) => r.released && Math.floor(r.released / 10) * 10 === dec }),
  trend: (n, k) => {
    const ids = new Set(fr.data.people.find((p) => p.name === n)?.trendSongs[k] || []);
    return { key: `t:${n}|${k}`, label: `${n}'s votes for ${TREND[k][1].toLowerCase()} songs`, people: [n], test: (r) => ids.has(r.id) };
  },
  new: () => ({ key: "new", label: `new thanks to ${fr.data.single ? fr.data.latest : `the ${fr.data.latest} votes`}`, test: (r) => r.move?.type === "new" }),
  shared: () => ({ key: "shared", label: "picked by 2 or more people", test: (r) => r.voters.length > 1 }),
  t2k: () => ({ key: "t2k", label: `in the Top 2000 ${fr.data.stats.latestT2k || ""}`, test: (r) => r.t2k?.latest }),
  never: () => ({ key: "never", label: "never in the Top 2000", test: (r) => !r.t2k }),
  mine: () => ({ key: "mine", label: "in your scrobbles", test: (r) => !!r.key }),
};
function setFilter(f) {
  fr.filter = f && fr.filter?.key === f.key ? null : f;
  fr.showAll = false;
  drawList();
  $("#frListCard").scrollIntoView({ behavior: "smooth", block: "start" });
}
// A song somewhere in the list: show it (clearing a filter that hides it), scroll to it and flash it.
function focusSong(id) {
  const d = fr.data, i = d.rows.findIndex((r) => r.id === id);
  if (i < 0) return;
  if (fr.filter && !fr.filter.test(d.rows[i])) fr.filter = null;
  if (i >= SHOW) fr.showAll = true;
  drawList();
  const li = $(`#frList li[data-id="${CSS.escape(id)}"]`);
  if (!li) return;
  li.scrollIntoView({ behavior: "smooth", block: "center" });
  li.classList.remove("flash"); void li.offsetWidth; li.classList.add("flash");
}

// ---------------------------------------------------------------- the list
async function frList() {
  let d;
  try { d = await api("/api/friends/list?" + new URLSearchParams({ group: activeGroup().id, years: (fr.years || []).join(",") })); }
  catch (e) { $("#frList").innerHTML = `<li class="none">${esc(e.message)}</li>`; return; }
  fr.data = d;
  fr.showAll = false;
  drawYears(d);
  if (!d.rows.length) {
    $("#frTitle").textContent = "Your list";
    $("#frInfo").textContent = d.ticked.length ? "None of the ticked people has a vote list." : "Tick at least one person above.";
    ["#frList", "#frCards", "#frDropped", "#frPeople", "#frExtra", "#frFilter"].forEach((s) => ($(s).innerHTML = ""));
    return;
  }
  // Asked for from another page: that person's votes (when they count in this group and years).
  if (fr.pending) {
    if (d.voters.includes(fr.pending)) fr.filter = FILTERS.person(fr.pending);
    else toast(`${fr.pending} isn't ticked in "${d.group.name}" (or has no vote list in these years).`, 6000);
    fr.pending = null;
  }
  // A filter on someone who's no longer ticked would show nothing: drop it.
  if (fr.filter?.people?.some((n) => !d.voters.includes(n))) fr.filter = null;
  const s = d.stats;
  $("#frTitle").textContent = `${d.group.name} · ${d.all ? "all years" : yearsText(d.years)}`;
  const cmp = !d.prevYears.length ? "" : d.single ? `Colours and arrows: compared with ${d.prevYears[0]}.`
    : `Colours and arrows: what <b>${d.latest}</b> changed (the list with ${d.latest} vs without it).`;
  $("#frInfo").innerHTML = `${d.voters.length} voter${d.voters.length === 1 ? "" : "s"} (tap one for their votes): ${d.voters.map((n) => dot(n)).join("")}`
    + (s.noLists.length ? ` · no vote lists in these years: ${s.noLists.map(esc).join(", ")}` : "")
    + `<br>${fmt(s.votes)} votes, one per person per year. Most votes first; equal votes in the order of the Top 2000 ${s.latestT2k || ""}. ${cmp}`
    + (d.prevYears.length && !d.single ? ` In ${d.latest}: ${s.latestVoters.map((n) => dot(n)).join("") || "nobody"}` : "");
  $("#frDropped").innerHTML = d.dropped.length ? `<details class="fr-dropped"><summary>Out since ${d.prevYears[0]}: ${d.dropped.length} song${d.dropped.length === 1 ? "" : "s"}</summary>
    <ol class="t2k-list">${d.dropped.map((r) => `<li class="t2k-row fr-row chg-out"><span class="t2k-pos was" title="Position in ${d.prevYears[0]}">${r.was}</span>
      <span class="t2k-text"><span class="t">${esc(r.title)}${t2kChip(r.t2k)}</span><span class="a">${esc(r.artist)}</span><span class="fr-dots">${voterDots(r.voters)}</span></span>
      <span class="fr-votes">${r.votes}</span><span class="t2k-mv"><span class="mv out">out</span></span></li>`).join("")}</ol></details>` : "";
  drawList();
  frCards(d);
  frPeople(d);
  frSpotifyDefaults(d);
  frShareDefaults(d);
}
// The rows (filtered), the filter bar, and the circles of the filtered people highlighted.
function drawList() {
  const d = fr.data, f = fr.filter;
  const rows = f ? d.rows.filter(f.test) : d.rows;
  $("#frFilter").innerHTML = f ? `<span class="fr-filterchip">Showing: <b>${esc(f.label)}</b> · ${fmt(rows.length)} song${rows.length === 1 ? "" : "s"}
    <button type="button" class="link-btn" data-clear="1" title="Show the whole list">× show all</button></span>` : "";
  const shown = fr.showAll ? rows : rows.slice(0, SHOW);
  $("#frList").innerHTML = (shown.map(frRow).join("") || `<li class="none">No songs.</li>`)
    + (shown.length < rows.length ? `<li class="none"><button type="button" class="btn grey fr-more" data-more="1">Show all ${fmt(rows.length)} songs</button></li>` : "");
  $("#frInfo").querySelectorAll(".fr-dot").forEach((el) => el.classList.toggle("me", !!f?.people?.includes(el.dataset.person)));
  $$("#frPeople tr[data-person]").forEach((tr) => tr.classList.toggle("on", !!f?.people?.includes(tr.dataset.person)));
}
function frMove(m) {
  const d = fr.data, what = d.single ? `in ${d.prevYears[0]}` : `without ${d.latest}`;
  if (!m) return "";
  if (m.type === "same") return `<span class="mv same" title="Same place as ${what}">=</span>`;
  if (m.type === "up") return `<span class="mv up" title="${m.n} higher than ${what} (#${m.was})">▲${m.n}</span>`;
  if (m.type === "down") return `<span class="mv down" title="${m.n} lower than ${what} (#${m.was})">▼${m.n}</span>`;
  return `<span class="mv icon" title="New: on the list thanks to ${d.single ? d.latest : `the ${d.latest} votes`}">✨</span>`;
}
function frRow(r) {
  const chg = r.move ? ` chg-${r.move.type}` : "";
  const extra = [r.released, r.plays ? `<span class="t2k-mine">♪ ${fmt(r.plays)}</span>` : ""].filter(Boolean).join(" · ");
  return `<li class="t2k-row fr-row${chg}${r.plays ? " mine" : ""}" data-id="${esc(r.id)}"${r.key ? ` data-key="${esc(r.key)}"` : ""}>
    <span class="t2k-pos">${r.pos}</span>
    <span class="t2k-text"><span class="t">${esc(r.title)}${t2kChip(r.t2k)}</span><span class="a">${esc(r.artist)}${extra ? ` · ${extra}` : ""}</span>
      <span class="fr-dots">${voterDots(r.voters)}</span></span>
    <span class="fr-votes" title="${r.votes} vote${r.votes === 1 ? "" : "s"} from ${r.voters.length} ${r.voters.length === 1 ? "person" : "people"}">${r.votes}</span>
    <span class="t2k-mv">${frMove(r.move)}</span></li>`;
}
// Taps anywhere on the page: a voter's circle = their votes; the filter bar's × = everything; "show all".
$(".page[data-page=friends]").addEventListener("click", (e) => {
  const t = e.target;
  if (t.closest(".fr-pill")) return;                          // circles in the people pills belong to the tick box
  const p = t.closest(".fr-dot[data-person]");
  if (p) { e.stopPropagation(); setFilter(FILTERS.person(p.dataset.person)); return; }
  if (t.closest("[data-clear]")) { setFilter(null); return; }
  if (t.closest("[data-more]")) { fr.showAll = true; drawList(); }
});
onHold($("#frList"), "li.fr-row[data-key]", (li) => openDive("song", li.dataset.key));

// ---------------------------------------------------------------- cards (tidbits): tap = filter or find the song
function frCards(d) {
  const s = d.stats, song = (x) => x ? `${esc(x.title)} <span class="hint">· ${esc(x.artist)}</span>` : "–";
  const card = (v, l, attr) => `<div class="stat link" ${attr}><div class="v">${v}</div><div class="l">${l}</div></div>`;
  const by = d.single ? d.latest : `the ${d.latest} votes`;
  const focus = (x) => `data-focus="${esc(x.id)}" title="Tap: find it in the list"`;
  const filt = (k, tip) => `data-filter="${k}" title="Tap: ${esc(tip)}"`;
  $("#frCards").innerHTML = [
    card("#1", `${song(s.top)} · <b>${s.top.votes} votes</b> from ${s.top.voters.length}`, focus(s.top)),
    card(fmt(s.songs), `songs, <b>${fmt(s.shared)}</b> picked by 2+ people · ${fmt(s.votes)} votes`, filt("shared", "only songs picked by 2+ people")),
    d.prevYears.length ? card(`<span class="mv new">✨ ${s.newSongs}</span>`, `new songs thanks to ${by}${s.dropped ? ` · ${s.dropped} out` : ""}`, filt("new", "only these songs")) : "",
    s.climber ? card(`<span class="mv up">▲${s.climber.move.n}</span>`, `biggest climber with ${by}: ${song(s.climber)}`, focus(s.climber)) : "",
    card(`${Math.round((100 * s.inT2k) / s.songs)}%`, `in the Top 2000 ${s.latestT2k || ""} (${fmt(s.inT2k)} songs)`, filt("t2k", "only these songs")),
    s.gem ? card("💎", `hidden gem: ${song(s.gem)} · ${s.gem.votes} votes, never in the Top 2000`, focus(s.gem)) : "",
    s.oldest ? card(s.oldest.released, `oldest: ${song(s.oldest)}`, focus(s.oldest)) : "",
    s.newest ? card(s.newest.released, `newest: ${song(s.newest)}`, focus(s.newest)) : "",
    s.loyal ? card(`${s.loyal.times}×`, `most loyal: ${esc(s.loyal.name)} voted ${song(s.loyal)}`, focus(s.loyal)) : "",
    card(`♪ ${fmt(s.mine)}`, `of these songs are in your scrobbles`, filt("mine", "only songs you play")),
  ].join("");
}
$("#frCards").addEventListener("click", (e) => {
  const c = e.target.closest(".stat[data-focus], .stat[data-filter]");
  if (!c || e.target.closest(".t2k-chip")) return;
  if (c.dataset.focus) focusSong(c.dataset.focus);
  else setFilter(FILTERS[c.dataset.filter]());
});

// ---------------------------------------------------------------- per voter, twins, decades
function frPeople(d) {
  const bar = (p) => `<span class="fr-profile">${Object.keys(TREND).filter((k) => p.trends[k]).map((k) =>
    `<span data-trend="${k}" style="flex:${p.trends[k]};background:${TREND[k][0]}" title="${TREND[k][1]}: ${p.trends[k]} of ${p.votes} votes (${Math.round((100 * p.trends[k]) / p.votes)}%) · tap: these songs"></span>`).join("")}</span>`;
  const lean = (tr, n) => {
    const top = Object.keys(TREND).sort((a, b) => tr[b] - tr[a])[0];
    return tr[top] / n >= 0.4 ? TREND[top][1].toLowerCase() : "mixed";
  };
  $("#frPeople").innerHTML = `
    <div class="fr-tablewrap"><table class="fr-table">
      <thead><tr><th>Voter</th><th title="Years with a vote list (of the chosen years)">Years</th><th title="Votes (and different songs)">Votes</th>
        <th title="Average age of the songs when voted (release year known for most Top 2000 songs)">Avg age</th>
        <th>Voting profile</th><th title="Songs only this person voted for (in this group)">Own picks</th>
        <th title="Songs they voted for in 2 or more years">Repeats</th><th title="Different songs in your scrobbles">♪</th></tr></thead>
      <tbody>${d.people.map((p) => `<tr data-person="${esc(p.name)}" title="Tap: ${esc(p.name)}'s votes"><td>${dot(p.name)} ${esc(p.name)}</td>
        <td title="${p.rounds.join(", ")}">${p.rounds.length}</td>
        <td>${p.votes} <small class="hint">(${p.songs} songs${p.free ? `, ${p.free} free` : ""})</small></td>
        <td>${p.age === null ? "–" : `${p.age} yr`}</td>
        <td>${bar(p)} <small class="hint">${lean(p.trends, p.votes)}</small></td>
        <td>${p.unique}</td><td>${p.repeat}</td><td>${p.mine}</td></tr>`).join("")}</tbody></table></div>
    <div class="fr-legend hint">${Object.values(TREND).map(([c, n, t]) => `<span title="${esc(t)}"><i style="background:${c}"></i>${n}</span>`).join("")}
      <span>· tap a voter for their votes, a colour for those songs</span></div>`;
  const tw = d.stats.twins.filter((t) => t.common);
  $("#frExtra").innerHTML = `
    <div class="fr-twins"><h3 class="sub">Taste twins</h3>${tw.length ? tw.map((t) => `<div class="fr-twin" data-a="${esc(t.a)}" data-b="${esc(t.b)}" title="Tap: songs both picked">${dot(t.a)}${dot(t.b)}
      <span>${esc(t.a)} &amp; ${esc(t.b)}</span><b>${t.common} in common</b><span class="hint">${t.pct}%</span></div>`).join("") : '<p class="hint">No songs in common.</p>'}</div>
    <div class="fr-decades"><h3 class="sub">Votes per decade <span class="hint">(tap a bar)</span></h3><div class="fr-chart"><canvas id="frDecades" aria-label="Votes per decade"></canvas></div></div>`;
  const dec = Object.entries(d.stats.decades).filter(([k]) => k !== "?").sort((a, b) => a[0] - b[0]);
  fr.chart?.destroy();
  fr.chart = new Chart($("#frDecades"), {
    type: "bar",
    data: { labels: dec.map(([k]) => `${String(k).slice(2)}s`), datasets: [{ data: dec.map(([, n]) => n), backgroundColor: css("--accent"), borderRadius: 4 }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false },
      tooltip: { callbacks: { title: (i) => `${dec[i[0].dataIndex][0]}s`, label: (i) => `${i.raw} votes · tap: these songs` } } },
      onClick: (e, els) => { if (els.length) setFilter(FILTERS.decade(Number(dec[els[0].index][0]))); },
      onHover: (e, els) => { e.native.target.style.cursor = els.length ? "pointer" : "default"; },
      scales: { x: { grid: { display: false }, ticks: { color: css("--muted") } }, y: { beginAtZero: true, ticks: { precision: 0, color: css("--muted") }, grid: { color: css("--line") } } } },
  });
}
$("#frPeople").addEventListener("click", (e) => {
  if (e.target.closest(".fr-dot")) return;                  // handled by the page-wide circle tap
  const seg = e.target.closest("[data-trend]"), tr = e.target.closest("tr[data-person]");
  if (!tr) return;
  e.stopPropagation();
  setFilter(seg ? FILTERS.trend(tr.dataset.person, seg.dataset.trend) : FILTERS.person(tr.dataset.person));
});
$("#frExtra").addEventListener("click", (e) => {
  const tw = e.target.closest(".fr-twin");
  if (!tw) return;
  e.stopPropagation();
  setFilter(FILTERS.pair(tw.dataset.a, tw.dataset.b));
});

// ---------------------------------------------------------------- Spotify (the list as shown: with the filter, if any)
function frSpotifyDefaults(d) {
  $("#frPlName").value = `Friends2000 · ${d.group.name} ${d.all ? yearsText(d.available) : yearsText(d.years)}`;
  const n = d.rows.length, two = d.rows.filter((r) => r.voters.length > 1).length;
  $("#frPlSize").innerHTML = [["all", `All ${n} songs`], ["two", `Picked by 2+ people (${two})`], ["shown", "As filtered in the list"],
    ...[25, 50, 100, 200].filter((x) => x < n).map((x) => [x, `Top ${x}`])]
    .map(([v, l]) => `<option value="${v}">${l}</option>`).join("");
  $("#frPlMsg").textContent = "";
}
// The songs for a playlist, in list order, as chosen under "Songs" (top N, all, voted by 2+, or what's shown).
// No cap here: the Soundiiz file takes them all; "Create on Spotify" caps itself at 500 (see the engine).
function frPlaylistTracks(d) {
  const size = $("#frPlSize").value;
  const rows = size === "all" ? d.rows : size === "two" ? d.rows.filter((r) => r.voters.length > 1)
    : size === "shown" ? (fr.filter ? d.rows.filter(fr.filter.test) : d.rows) : d.rows.slice(0, Number(size));
  return rows.map((r) => ({ artist: r.artist, track: r.title }));
}
$("#frPlSoundiiz").addEventListener("click", () => {
  const d = fr.data;
  if (d?.rows.length) soundiizExport($("#frPlName").value, frPlaylistTracks(d), $("#frPlMsg"));
});
$("#frPlCreate").addEventListener("click", async () => {
  const d = fr.data;
  if (!d?.rows.length) return;
  const size = $("#frPlSize").value;
  const tracks = frPlaylistTracks(d).slice(0, 500);               // Spotify via this app: at most 500 songs
  const btn = $("#frPlCreate"), msg = $("#frPlMsg");
  const sp = await api("/api/spotify/status").catch(() => null);
  if (!sp?.connected) {
    msg.className = "msg err";
    msg.innerHTML = sp?.configured ? "Connect Spotify first (top of the page)." : 'Set up Spotify first in <a href="settings.html#spotify">Settings → Spotify</a>.';
    return;
  }
  btn.disabled = true; btn.textContent = "Making the playlist…";
  const prog = spotifyProgress(msg, tracks.length);
  try {
    const r = await api("/api/spotify/create", { method: "POST", body: JSON.stringify({
      name: $("#frPlName").value, max: 500, tracks, job: prog.job,
      description: `${d.group.name}: ${d.voters.join(", ")} · Top 2000 votes ${d.all ? "all years" : yearsText(d.years)}${size === "shown" && fr.filter ? ` (${fr.filter.label})` : ""}, most votes first (made with Scrobble Studio)` }) });
    prog.stop();
    msg.innerHTML = spotifyReport(r);
    if (!$("#frShPlaylist").value) $("#frShPlaylist").value = r.url;      // ready for "Share with friends"
  } catch (e) { prog.stop(); msg.className = "msg err"; msg.textContent = e.message; }
  btn.disabled = false; btn.textContent = "Create on Spotify";
});

// ---------------------------------------------------------------- share with friends (share/index.html)
// Makes an encrypted file of this list (engine: friends/share) and saves it as <id>.json. It goes in share/ on the
// website (commit + push); friends open share/ and type the password, which picks the file. Below: the shares made
// on this device and whether each is online yet.
const shareLink = () => new URL("share/", location.href).href;
function frShareDefaults(d) {
  $("#frShTitle").value = `${d.group.name} · Top 2000 votes ${d.all ? yearsText(d.available) : yearsText(d.years)}`;
  frShares();
}
async function frShares() {
  let r;
  try { r = await api("/api/friends/shares"); } catch { return; }
  const dir = await shareDirGet(), dirOk = !!(await shareDirReady(false));
  const when = (iso) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  const state = { same: ["ok", "online"], other: ["warn", "another version is online"], missing: ["wait", "not online yet"] };
  const waiting = frRefreshed?.files.length || 0;
  const folder = `<p class="hint fr-shdir">${dir ? `Share files are saved in the <b>${esc(dir.name)}</b> folder${dirOk ? "" : " (the browser asks for permission again on the next save)"}.
      <button type="button" class="link-btn" data-linkdir="1">change</button> <button type="button" class="link-btn" data-unlinkdir="1">use downloads</button>`
    : `Share files go to your downloads. <button type="button" class="link-btn" data-linkdir="1">Save them straight into the website's share folder…</button>`}</p>`;
  $("#frShares").innerHTML = folder + (waiting ? `<p class="msg"><b>${waiting} share${waiting === 1 ? " was" : "s were"} remade with the newest vote lists.</b>
      <button type="button" class="btn" data-saverefresh="1">Save ${waiting === 1 ? "it" : "them"}</button></p>` : "")
    + (r.shares.length ? `<h3 class="sub">Made on this device</h3><ul class="fr-sharelist">${r.shares.map((x) => {
    const [cls, txt] = state[x.online] || ["", "can't check (offline?)"];
    const keep = x.auto ? `<span class="fr-shstate ok" title="Remade by itself when the vote lists change">kept up to date</span>`
      : x.stale ? `<span class="fr-shstate warn" title="Made from older vote lists. Make it again with the same password (and “Keep it up to date” on) to have it remade by itself from now on.">older vote lists</span>` : "";
    return `<li><b>${esc(x.title)}</b> <span class="fr-shstate ${cls}">${txt}</span> ${keep}<br>
      <small class="hint">${esc(x.group)} · ${x.all ? "all years" : yearsText(x.years)} · ${x.songs} songs · ${x.voters} voters · made ${when(x.made)} · file ${esc(x.id)}.json</small>
      <button type="button" class="link-btn" data-forget="${esc(x.id)}" title="Forget it here (the file online stays until it's removed from share/)">forget</button></li>`;
  }).join("")}</ul><p class="hint">Link for friends: <a href="${esc(shareLink())}" target="_blank" rel="noopener">${esc(shareLink())}</a>
    <button type="button" class="link-btn" data-copylink="1">copy</button></p>` : "");
}
$("#frShares").addEventListener("click", async (e) => {
  if (e.target.closest("[data-linkdir]")) return linkShareDir();
  if (e.target.closest("[data-unlinkdir]")) { await window.Engine.db.set("shareDir", null); return frShares(); }
  if (e.target.closest("[data-saverefresh]")) return frAutoShares(true);
  const f = e.target.closest("[data-forget]");
  if (f && confirm("Forget this share on this device? The file online stays until it's removed from share/ on the website.")) {
    await api("/api/friends/shares", { method: "POST", body: JSON.stringify({ forget: f.dataset.forget }) }).catch(() => {});
    frShares();
  }
  if (e.target.closest("[data-copylink]")) { try { await navigator.clipboard.writeText(shareLink()); toast("Link copied"); } catch { toast(shareLink(), 8000); } }
});
// ---- where share files go: straight into the website's share folder on this PC (linked once; Chrome/Edge), else
// your downloads. The folder handle is kept in this device's storage; the browser may ask again for permission
// after a restart (one click), unless you allowed it "on every visit".
const shareDirGet = () => window.Engine.db.get("shareDir").catch(() => null);
async function shareDirReady(ask) {
  const h = await shareDirGet();
  if (!h?.queryPermission) return null;
  let p = await h.queryPermission({ mode: "readwrite" });
  if (p !== "granted" && ask) p = await h.requestPermission({ mode: "readwrite" }).catch(() => "denied");
  return p === "granted" ? h : null;
}
// Saves one file: "folder" (written into the linked share folder), "download", or null (no permission; ask=false).
async function saveShareFile(name, text, { ask = true, fallback = true } = {}) {
  const dir = await shareDirReady(ask);
  if (dir) {
    const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
    await w.write(text); await w.close();
    return "folder";
  }
  if (!fallback) return null;
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([text], { type: "application/json" })), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return "download";
}
async function linkShareDir() {
  if (!window.showDirectoryPicker) { toast("This browser can't save into a folder: use Chrome or Edge on a PC. Files go to your downloads.", 7000); return; }
  let h;
  try { h = await window.showDirectoryPicker({ id: "ss-share", mode: "readwrite" }); } catch { return; }
  let ok = h.name === "share";
  try { await h.getFileHandle("index.html"); } catch { ok = false; }
  if (!ok && !confirm(`“${h.name}” doesn't look like the website's share folder (web\\share, with index.html in it). Use it anyway?`)) return;
  await window.Engine.db.set("shareDir", h);
  toast(`Share files now go to the “${h.name}” folder.`, 5000);
  frShares();
}
// After the vote lists changed: remake the shares kept up to date here and save them. Without permission for the
// folder yet (needs a click), a button offers to do it.
let frRefreshed = null;
async function frAutoShares(click = false) {
  const r = frRefreshed || await api("/api/friends/refresh", { method: "POST", body: "{}" }).catch(() => null);
  if (!r?.files.length) { frRefreshed = null; return; }
  frRefreshed = r;
  const saved = [];
  for (const f of r.files) {
    const how = await saveShareFile(f.name, f.file, { ask: click, fallback: click }).catch(() => null);
    if (!how) break;
    saved.push(f.id);
  }
  if (saved.length) {
    await api("/api/friends/refresh", { method: "POST", body: JSON.stringify({ commit: saved }) });
    toast(`Remade ${saved.length} share${saved.length === 1 ? "" : "s"} with the newest vote lists${(await shareDirReady(false)) ? " (saved in the share folder)" : " (in your downloads)"}.`, 6000);
  }
  frRefreshed = saved.length === r.files.length ? null : { ...r, files: r.files.filter((f) => !saved.includes(f.id)) };
  frShares();
}
$("#frShMake").addEventListener("click", async () => {
  const d = fr.data, msg = $("#frShMsg"), btn = $("#frShMake");
  if (!d?.rows.length) return;
  const pw = $("#frShPw").value, pw2 = $("#frShPw2").value;
  msg.className = "msg err";
  if (pw.trim().length < 10) { msg.textContent = "Use a password of at least 10 characters (a short sentence works well)."; return; }
  if (pw !== pw2) { msg.textContent = "The two passwords aren't the same."; return; }
  btn.disabled = true; btn.textContent = "Encrypting…";
  msg.className = "msg"; msg.textContent = "";
  try {
    const r = await api("/api/friends/share", { method: "POST", body: JSON.stringify({ group: d.group.id, years: d.all ? [] : d.years,
      title: $("#frShTitle").value, playlist: $("#frShPlaylist").value, password: pw, keep: $("#frShKeep").checked }) });
    const how = await saveShareFile(r.name, r.file);
    $("#frShPw").value = $("#frShPw2").value = "";
    msg.className = "msg ok";
    msg.innerHTML = `<b>Saved ${esc(r.name)}</b> (${fmt(r.share.songs)} songs) ${how === "folder" ? "in the share folder" : "in your downloads"}.`
      + (r.replaced ? `<br>This password was already used for “${esc(r.replaced.title)}”: this file replaces that one.` : "")
      + (r.share.auto ? "<br>Kept up to date: when the vote lists change, it's remade by itself here." : "")
      + `<br>Next: ${how === "folder" ? "push it (<code>top2000-tools\\publish-shares.ps1</code>, or ask Claude)" : "put it in the <code>share</code> folder of the website and push it (or ask Claude)"}, then send friends the link and the password.`;
  } catch (e) { msg.className = "msg err"; msg.textContent = e.message; }
  btn.disabled = false; btn.textContent = "Make share file";
  frShares();
});
