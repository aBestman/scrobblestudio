// Friends2000 page: your own Top 2000 from the vote lists of the friends you tick (engine-friends.js).
// Top: groups of friends; tick who counts (members and others). Then the list for one voting round, compared with
// the round before (row colour + arrows), with a coloured circle per voter, cards with tidbits, a Spotify button,
// and per person: average song age, voting profile (rising / dipping songs …), taste twins and decades.
// Address: #friends. Uses helpers from app.js ($, $$, esc, fmt, css, toast, onHold, openDive).
const fr = { state: null, data: null, year: null, chart: null, busy: false };
const TREND = {
  rising: ["#1a9e48", "Rising", "Climbed 25+ places in the Top 2000 just before the vote"],
  steady: ["#9a9aa2", "Steady", "In the Top 2000, within 25 places of the edition before"],
  dipping: ["#d51007", "Dipping", "Dropped 25+ places in the Top 2000 just before the vote"],
  fresh: ["#2f6fdf", "Fresh", "Just entered (or returned to) the Top 2000"],
  dropped: ["#e8a317", "Dropped out", "Was in the Top 2000 before, not in the latest edition before the vote"],
  outside: ["#8e44ad", "Never in it", "Not in any Top 2000 before the vote"],
};

const frPerson = (name) => fr.state.people.find((p) => p.name === name) || { name, initials: name.slice(0, 2), color: "#888" };
const dot = (name, extra = "") => { const p = frPerson(name); return `<span class="fr-dot${extra}" style="--c:${p.color}" title="${esc(name)}">${esc(p.initials)}</span>`; };
const activeGroup = () => fr.state.groups.find((g) => g.id === fr.state.active) || fr.state.groups[0];

async function loadFriends() {
  try {
    fr.state = await api("/api/friends/state");
  } catch (e) { $("#frGroups").innerHTML = `<p class="hint">${esc(e.message)}</p>`; return; }
  if (!fr.state.loaded) {
    $("#frGroups").innerHTML = `<h2>Friends2000</h2><p class="hint">No vote lists on this device yet. Load them in
      <a href="settings.html#votes">Settings → 5 · Top 2000 vote lists</a> with the password, then come back.</p>`;
    ["#frCards", "#frList", "#frDropped", "#frPeople", "#frExtra"].forEach((s) => ($(s).innerHTML = ""));
    $("#frBody").hidden = true;
    return;
  }
  $("#frBody").hidden = false;
  drawGroups();
  await frList();
}
window.loadFriends = loadFriends;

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
  const b = e.target.closest("button");
  if (!b) return;
  const g = activeGroup();
  if (b.dataset.group) { fr.year = null; groupDo({ do: "select", id: b.dataset.group }); }
  else if (b.dataset.member) groupDo({ do: "member", id: g.id, person: b.dataset.member, on: b.dataset.on === "1" });
  else if (b.dataset.all) groupDo({ do: "checkAll", id: g.id, scope: "members", on: b.dataset.all === "1" });
  else if (b.dataset.act === "add") { const name = prompt("Name of the new group (e.g. Playboys):"); if (name) { fr.year = null; groupDo({ do: "add", name }); } }
  else if (b.dataset.act === "rename") { const name = prompt("New name:", g.name); if (name) groupDo({ do: "rename", id: g.id, name }); }
  else if (b.dataset.act === "delete" && confirm(`Delete the group "${g.name}"? (The people and their vote lists stay.)`)) groupDo({ do: "delete", id: g.id });
});

// ---------------------------------------------------------------- the list
async function frList() {
  let d;
  try { d = await api("/api/friends/list?" + new URLSearchParams({ group: activeGroup().id, year: fr.year || "" })); }
  catch (e) { $("#frList").innerHTML = `<li class="none">${esc(e.message)}</li>`; return; }
  fr.data = d;
  fr.year = d.year;
  $("#frYear").innerHTML = d.years.slice().reverse().map((y) => `<option${y === d.year ? " selected" : ""}>${y}</option>`).join("");
  $("#frYear").disabled = !d.years.length;
  if (!d.year) {
    $("#frTitle").textContent = "Your list";
    $("#frInfo").textContent = d.ticked.length ? "None of the ticked people has a vote list." : "Tick at least one person above.";
    ["#frList", "#frCards", "#frDropped", "#frPeople", "#frExtra"].forEach((s) => ($(s).innerHTML = ""));
    return;
  }
  $("#frTitle").textContent = `${d.group.name} ${d.year}`;
  $("#frInfo").innerHTML = `${d.voters.length} voter${d.voters.length === 1 ? "" : "s"}: ${d.voters.map((n) => dot(n)).join("")}`
    + (d.stats.notThisYear.length ? ` · no list for ${d.year}: ${d.stats.notThisYear.map(esc).join(", ")}` : "")
    + `<br>Most votes first; equal votes in the order of the real Top 2000 ${d.stats.latestT2k || ""}.`
    + (d.prevYear ? ` Colours and arrows: compared with ${d.prevYear}.` : "");
  $("#frList").innerHTML = d.rows.map(frRow).join("") || `<li class="none">No songs.</li>`;
  $("#frDropped").innerHTML = d.dropped.length ? `<details class="fr-dropped"><summary>Out since ${d.prevYear}: ${d.dropped.length} song${d.dropped.length === 1 ? "" : "s"}</summary>
    <ol class="t2k-list">${d.dropped.map((r) => `<li class="t2k-row fr-row chg-out"><span class="t2k-pos was" title="Position in ${d.prevYear}">${r.was}</span>
      <span class="t2k-text"><span class="t">${esc(r.title)}</span><span class="a">${esc(r.artist)}</span><span class="fr-dots">${r.voters.map((n) => dot(n)).join("")}</span></span>
      <span class="fr-votes">${r.votes}</span><span class="t2k-mv"><span class="mv out">out</span></span></li>`).join("")}</ol></details>` : "";
  frCards(d);
  frPeople(d);
  frSpotifyDefaults(d);
}
function frMove(m, prevYear) {
  if (!m) return "";
  if (m.type === "same") return `<span class="mv same" title="Same place as in ${prevYear}">=</span>`;
  if (m.type === "up") return `<span class="mv up" title="${m.n} higher than in ${prevYear} (#${m.was})">▲${m.n}</span>`;
  if (m.type === "down") return `<span class="mv down" title="${m.n} lower than in ${prevYear} (#${m.was})">▼${m.n}</span>`;
  if (m.type === "back") return `<span class="mv icon" title="Back: not in ${prevYear}, but voted for in an earlier round">↩️</span>`;
  return `<span class="mv icon" title="New: never voted for by these people before ${fr.data.year}">✨</span>`;
}
function frRow(r) {
  const chg = r.move ? ` chg-${r.move.type === "back" ? "new" : r.move.type}` : "";
  const extra = [r.released, r.real ? `NPO #${r.real}` : "not in the NPO list", r.plays ? `<span class="t2k-mine">♪ ${fmt(r.plays)}</span>` : ""].filter(Boolean).join(" · ");
  return `<li class="t2k-row fr-row${chg}${r.plays ? " mine" : ""}"${r.key ? ` data-key="${esc(r.key)}"` : ""}>
    <span class="t2k-pos">${r.pos}</span>
    <span class="t2k-text"><span class="t">${esc(r.title)}</span><span class="a">${esc(r.artist)} · ${extra}</span>
      <span class="fr-dots">${r.voters.map((n) => dot(n, r.free.includes(n) ? " free" : "")).join("")}</span></span>
    <span class="fr-votes" title="${r.votes} vote${r.votes === 1 ? "" : "s"}">${r.votes}</span>
    <span class="t2k-mv">${frMove(r.move, fr.data.prevYear)}</span></li>`;
}
$("#frYear").addEventListener("change", () => { fr.year = Number($("#frYear").value); frList(); });
onHold($("#frList"), "li.fr-row[data-key]", (li) => openDive("song", li.dataset.key));

// ---------------------------------------------------------------- cards (tidbits)
function frCards(d) {
  const s = d.stats, song = (x) => x ? `${esc(x.title)} <span class="hint">· ${esc(x.artist)}</span>` : "–";
  const card = (v, l, tip = "") => `<div class="stat"${tip ? ` title="${esc(tip)}"` : ""}><div class="v">${v}</div><div class="l">${l}</div></div>`;
  $("#frCards").innerHTML = [
    card(s.top ? `#1` : "–", `${song(s.top)}${s.top ? ` · <b>${s.top.votes} votes</b>` : ""}`),
    card(fmt(s.songs), `songs, <b>${fmt(s.shared)}</b> with 2+ votes · ${fmt(s.votes)} votes in all`),
    d.prevYear ? card(`<span class="mv new">✨ ${s.newSongs}</span>`, `new since ${d.prevYear} · ${s.dropped} out`) : "",
    s.climber ? card(`<span class="mv up">▲${s.climber.move.n}</span>`, `biggest climber: ${song(s.climber)}`) : "",
    card(`${s.songs ? Math.round((100 * s.inT2k) / s.songs) : 0}%`, `in the real Top 2000 ${s.latestT2k || ""} (${fmt(s.inT2k)} songs)`),
    s.gem ? card("💎", `hidden gem: ${song(s.gem)} · ${s.gem.votes} votes, not in the NPO list`) : "",
    s.oldest ? card(s.oldest.released, `oldest: ${song(s.oldest)}`) : "",
    s.newest ? card(s.newest.released, `newest: ${song(s.newest)}`) : "",
    s.loyal && s.loyal.times > 1 ? card(`${s.loyal.times}×`, `most loyal: ${esc(s.loyal.name)} voted ${song(s.loyal)}`) : "",
    card(`♪ ${fmt(s.mine)}`, `of these songs are in your scrobbles`),
  ].join("");
}

// ---------------------------------------------------------------- per person, twins, decades
function frPeople(d) {
  const bar = (tr, n) => `<span class="fr-profile">${Object.keys(TREND).filter((k) => tr[k]).map((k) =>
    `<span style="flex:${tr[k]};background:${TREND[k][0]}" title="${TREND[k][1]}: ${tr[k]} of ${n} (${Math.round((100 * tr[k]) / n)}%)"></span>`).join("")}</span>`;
  const lean = (tr, n) => {
    const top = Object.keys(TREND).sort((a, b) => tr[b] - tr[a])[0];
    return tr[top] / n >= 0.4 ? TREND[top][1].toLowerCase() : "mixed";
  };
  $("#frPeople").innerHTML = `
    <div class="fr-tablewrap"><table class="fr-table">
      <thead><tr><th>Voter</th><th title="Songs on the list">Songs</th><th title="Average age of the songs when voted (release year known for most Top 2000 songs)">Avg age</th>
        <th>Voting profile</th><th title="Songs only this person voted for (in this group)">Own picks</th>
        <th title="Songs also on their list the round before">Kept${d.prevYear ? ` from ${d.prevYear}` : ""}</th><th title="Songs in your scrobbles">♪</th></tr></thead>
      <tbody>${d.people.map((p) => `<tr><td>${dot(p.name)} ${esc(p.name)} <small class="hint">${p.editions} round${p.editions === 1 ? "" : "s"}</small></td>
        <td>${p.songs}${p.free ? ` <small class="hint">(${p.free} free)</small>` : ""}</td>
        <td>${p.age === null ? "–" : `${p.age} yr`}</td>
        <td>${bar(p.trends, p.songs)} <small class="hint">${lean(p.trends, p.songs)}</small></td>
        <td>${p.unique}</td><td>${p.kept === null ? "–" : p.kept}</td><td>${p.mine}</td></tr>`).join("")}</tbody></table></div>
    <div class="fr-legend hint">${Object.values(TREND).map(([c, n, t]) => `<span title="${esc(t)}"><i style="background:${c}"></i>${n}</span>`).join("")}</div>`;
  const tw = d.stats.twins.filter((t) => t.common);
  $("#frExtra").innerHTML = `
    <div class="fr-twins"><h3 class="sub">Taste twins ${d.year}</h3>${tw.length ? tw.map((t) => `<div class="fr-twin">${dot(t.a)}${dot(t.b)}
      <span>${esc(t.a)} &amp; ${esc(t.b)}</span><b>${t.common} in common</b><span class="hint">${t.pct}%</span></div>`).join("") : '<p class="hint">No songs in common.</p>'}</div>
    <div class="fr-decades"><h3 class="sub">Votes per decade</h3><div class="fr-chart"><canvas id="frDecades" aria-label="Votes per decade"></canvas></div></div>`;
  const dec = Object.entries(d.stats.decades).filter(([k]) => k !== "?").sort((a, b) => a[0] - b[0]);
  fr.chart?.destroy();
  fr.chart = new Chart($("#frDecades"), {
    type: "bar",
    data: { labels: dec.map(([k]) => `${String(k).slice(2)}s`), datasets: [{ data: dec.map(([, n]) => n), backgroundColor: css("--accent"), borderRadius: 4 }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false },
      tooltip: { callbacks: { title: (i) => `${dec[i[0].dataIndex][0]}s`, label: (i) => `${i.raw} votes` } } },
      scales: { x: { grid: { display: false }, ticks: { color: css("--muted") } }, y: { beginAtZero: true, ticks: { precision: 0, color: css("--muted") }, grid: { color: css("--line") } } } },
  });
}

// ---------------------------------------------------------------- Spotify
function frSpotifyDefaults(d) {
  $("#frPlName").value = `Friends2000 · ${d.group.name} ${d.year}`;
  const n = d.rows.length, two = d.rows.filter((r) => r.votes > 1).length;
  $("#frPlSize").innerHTML = [["all", `All ${n} songs`], ["two", `Songs with 2+ votes (${two})`], ...[25, 50, 100, 200].filter((x) => x < n).map((x) => [x, `Top ${x}`])]
    .map(([v, l]) => `<option value="${v}">${l}</option>`).join("");
  $("#frPlMsg").textContent = "";
}
$("#frPlCreate").addEventListener("click", async () => {
  const d = fr.data;
  if (!d?.rows.length) return;
  const size = $("#frPlSize").value;
  const rows = size === "all" ? d.rows : size === "two" ? d.rows.filter((r) => r.votes > 1) : d.rows.slice(0, Number(size));
  const tracks = rows.slice(0, 500).map((r) => ({ artist: r.artist, track: r.title }));
  const btn = $("#frPlCreate"), msg = $("#frPlMsg");
  const sp = await api("/api/spotify/status").catch(() => null);
  if (!sp?.connected) {
    msg.className = "msg err";
    msg.innerHTML = sp?.configured ? "Connect Spotify first (top of the page)." : 'Set up Spotify first in <a href="settings.html">Settings → 3</a>.';
    return;
  }
  btn.disabled = true; btn.textContent = `Looking up ${tracks.length} songs…`;
  msg.className = "msg"; msg.textContent = "Finding each song on Spotify; this takes a moment.";
  try {
    const r = await api("/api/spotify/create", { method: "POST", body: JSON.stringify({
      name: $("#frPlName").value, max: 500, tracks,
      description: `${d.group.name}: ${d.voters.join(", ")} · Top 2000 votes ${d.year}, most votes first (made with Scrobble Studio)` }) });
    msg.innerHTML = `<b>Added ${r.added} of ${tracks.length} songs.</b> <a href="${esc(r.url)}" target="_blank" rel="noopener">Open in Spotify</a>`
      + (r.missing.length ? `<br><span class="hint">Not found on Spotify (${r.missing.length}): ${r.missing.map(esc).join("; ")}</span>` : "");
  } catch (e) { msg.className = "msg err"; msg.textContent = e.message; }
  btn.disabled = false; btn.textContent = "Create on Spotify";
});
