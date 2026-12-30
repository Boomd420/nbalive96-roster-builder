/* NBA Live 96 Roster Builder
   CSV edits are kept in-browser. Team assignments and source URLs are separate metadata.
   No external libraries or remote services are required.
*/
(() => {
  "use strict";

  const STORAGE_KEY = "nbalive96_roster_builder_v1";
  const TEAMS = [
    "Atlanta Hawks","Boston Celtics","Charlotte Hornets","Chicago Bulls",
    "Cleveland Cavaliers","Dallas Mavericks","Denver Nuggets","Detroit Pistons",
    "Golden State Warriors","Houston Rockets","Indiana Pacers","Los Angeles Clippers",
    "Los Angeles Lakers","Miami Heat","Milwaukee Bucks","Minnesota Timberwolves",
    "New Jersey Nets","New York Knicks","Orlando Magic","Philadelphia 76ers",
    "Phoenix Suns","Portland Trail Blazers","Sacramento Kings","San Antonio Spurs",
    "Seattle SuperSonics","Utah Jazz","Washington Bullets"
  ];
  // These are the original CSV headers. The display label is separate from the raw header.
  const RATING_FIELDS = [
    ["FieldGoal","Field goal"],["ThreePoint","Three-point"],["FreeThrow","Free throw"],
    ["Dunk","Dunk"],["Steal","Steal"],["Block","Block"],["OffRebound","Offensive rebound"],
    ["DefRebound","Defensive rebound"],["BallControl","Ball control"],["DefAware","Defensive awareness"],
    ["Speed","Speed"],["Agility","Agility"],["Jump","Jump"],["Dribble","Dribble"],
    ["OffAware","Offensive awareness"],["Overall","Overall"]
  ];
  const STAT_FIELDS = [
    ["Games","Games"],["Starts","Starts"],["Minutes","Minutes"],
    ["FieldGoals","Field goals made"],["FieldGoalAttempts","Field goal attempts"],
    ["ThreePointers","Three-pointers made"],["ThreePointAttempts","Three-point attempts"],
    ["FreeThrows","Free throws made"],["reeThrowAttempts","Free throw attempts"],
    ["OffRebounds","Offensive rebounds"],["DefRebounds","Defensive rebounds"],
    ["Assists","Assists"],["Steals","Steals"],["TurnOvers","Turnovers"],
    ["Blocks","Blocks"],["Points","Points"],["Fouls","Personal fouls"]
  ];
  const ID_FIELDS = [
    ["JerseyNumber","jersey"],["Position","position"],["Height","height"],
    ["Weight","weight"],["School","school"],["SkinTone","skinTone"]
  ];

  const $ = id => document.getElementById(id);
  let headers = [];
  let rows = [];
  let originalRows = [];
  let selectedIndex = -1;
  let selectedTeam = TEAMS[0];
  let assignments = {};
  let sourceLinks = {};
  let currentFileName = "NBALIVE96OGROS.CSV";
  let dirty = false;
  let brefPlayers = [];
  let brefSelectedPlayer = null;
  let brefSelectedSourceIndex = -1;
  let brefLoadedSeason = null;
  const BREF_CACHE_PREFIX = "nbalive96_bref_season_v1_";
  const BREF_STAT_MAP = [
    ["Games", "g", "Games"], ["Starts", "gs", "Games started"], ["Minutes", "mp", "Minutes"],
    ["FieldGoals", "fg", "Field goals made"], ["FieldGoalAttempts", "fga", "Field goal attempts"],
    ["ThreePointers", "fg3", "Three-pointers made"], ["ThreePointAttempts", "fg3a", "Three-point attempts"],
    ["FreeThrows", "ft", "Free throws made"], ["reeThrowAttempts", "fta", "Free throw attempts"],
    ["OffRebounds", "orb", "Offensive rebounds"], ["DefRebounds", "drb", "Defensive rebounds"],
    ["Assists", "ast", "Assists"], ["Steals", "stl", "Steals"], ["TurnOvers", "tov", "Turnovers"],
    ["Blocks", "blk", "Blocks"], ["Points", "pts", "Points"], ["Fouls", "pf", "Personal fouls"]
  ];

  function parseCSV(text) {
    const result = [];
    let row = [], field = "", quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else quoted = false;
        } else field += c;
      } else if (c === '"') quoted = true;
      else if (c === ",") { row.push(field); field = ""; }
      else if (c === "\n") { row.push(field); result.push(row); row = []; field = ""; }
      else if (c !== "\r") field += c;
    }
    if (field.length || row.length) { row.push(field); result.push(row); }
    return result;
  }

  function csvEscape(value) {
    const s = value == null ? "" : String(value);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function makeCSV() {
    return [headers, ...rows].map(r => r.map(csvEscape).join(",")).join("\r\n") + "\r\n";
  }

  function headerIndex(baseName) {
    return headers.findIndex(h => h === baseName || h.startsWith(baseName + ":"));
  }

  function getField(row, baseName) {
    const i = headerIndex(baseName);
    return i < 0 ? "" : (row[i] ?? "");
  }

  function setField(row, baseName, value) {
    const i = headerIndex(baseName);
    if (i >= 0) row[i] = String(value ?? "").trim();
  }

  function playerName(row) {
    const first = getField(row, "FirstName").trim();
    const last = getField(row, "LastName").trim();
    return [first, last].filter(Boolean).join(" ") || "(Unnamed player)";
  }

  function rowKey(index) { return String(index); }

  function teamFor(index) {
    return assignments[rowKey(index)] || "";
  }

  function saveLocal() {
    if (!headers.length) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        version: 1, headers, rows, originalRows, assignments, sourceLinks, currentFileName,
        savedAt: new Date().toISOString()
      }));
      dirty = false;
      $("saveMessage").textContent = "Saved in this browser at " + new Date().toLocaleTimeString();
    } catch (err) {
      $("saveMessage").textContent = "Browser storage is full. Export a CSV backup.";
    }
  }

  function restoreLocal() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.headers) || !Array.isArray(data.rows)) return false;
      headers = data.headers;
      rows = data.rows;
      originalRows = Array.isArray(data.originalRows) ? data.originalRows : rows.map(r => [...r]);
      assignments = data.assignments || {};
      sourceLinks = data.sourceLinks || {};
      currentFileName = data.currentFileName || currentFileName;
      return true;
    } catch (_) { return false; }
  }

  function setEnabled(enabled) {
    ["teamSelect","teamSearch","assignSearch","assignPlayer","assignButton",
     "playerSearch","exportCsv","exportAssignments"].forEach(id => $(id).disabled = !enabled);
  }

  function updateStats() {
    const assigned = Object.keys(assignments).filter(k => assignments[k] && rows[Number(k)]).length;
    $("playerCount").textContent = rows.length;
    $("assignedCount").textContent = assigned;
    $("unassignedCount").textContent = Math.max(0, rows.length - assigned);
    $("columnCount").textContent = headers.length;
  }

  function populateTeams() {
    $("teamSelect").innerHTML = TEAMS.map(t => `<option value="${escapeHTML(t)}">${escapeHTML(t)}</option>`).join("");
    $("teamSelect").value = selectedTeam;
  }

  function escapeHTML(s) {
    return String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  }

  function renderTeamRoster() {
    const query = $("teamSearch").value.toLowerCase().trim();
    const members = Object.keys(assignments).map(Number)
      .filter(i => rows[i] && assignments[String(i)] === selectedTeam)
      .sort((a,b) => playerName(rows[a]).localeCompare(playerName(rows[b])));
    $("teamPlayerCount").textContent = members.length;
    const filtered = members.filter(i => playerName(rows[i]).toLowerCase().includes(query));
    $("teamRoster").classList.toggle("empty-state", filtered.length === 0);
    $("teamRoster").innerHTML = filtered.length ? filtered.map(i => `
      <div class="roster-item">
        <button class="roster-name" data-player="${i}">${escapeHTML(playerName(rows[i]))}</button>
        <button class="mini-button danger" data-unassign="${i}" title="Remove from team">×</button>
      </div>`).join("") : `<p class="muted">${members.length ? "No matching players." : "No players assigned to this team yet."}</p>`;
  }

  function renderAllPlayers() {
    const query = $("playerSearch").value.toLowerCase().trim();
    const matches = rows.map((r,i) => ({i,name:playerName(r)}))
      .filter(x => x.name.toLowerCase().includes(query))
      .slice(0, 500);
    $("allPlayers").classList.toggle("empty-state", matches.length === 0);
    $("allPlayers").innerHTML = matches.length ? matches.map(x => `
      <button class="browser-player ${selectedIndex === x.i ? "selected" : ""}" data-player="${x.i}">
        <span>${escapeHTML(x.name)}</span><small>${escapeHTML(teamFor(x.i) || "Unassigned")} · Record ${x.i + 1}</small>
      </button>`).join("") : "<p class='muted'>No matching players.</p>";
  }

  function renderAssignMatches() {
    const query = $("assignSearch").value.toLowerCase().trim();
    const matches = rows.map((r,i) => ({i,name:playerName(r)}))
      .filter(x => x.name.toLowerCase().includes(query))
      .slice(0, 250);
    $("assignPlayer").innerHTML = matches.map(x =>
      `<option value="${x.i}">${escapeHTML(x.name)} — ${escapeHTML(teamFor(x.i) || "Unassigned")} [#${x.i + 1}]</option>`
    ).join("");
  }

  function makeField(base, label, value) {
    const id = "field_" + base;
    return `<div><label for="${id}">${escapeHTML(label)}</label><input id="${id}" data-base="${escapeHTML(base)}" inputmode="decimal" value="${escapeHTML(value)}"></div>`;
  }

  function selectPlayer(index) {
    if (!rows[index]) return;
    selectedIndex = index;
    const row = rows[index];
    $("editorEmpty").hidden = true;
    $("playerForm").hidden = false;
    $("recordNumber").textContent = "#" + (index + 1);
    $("editorPlayerTitle").textContent = playerName(row);
    $("selectedTeamTag").textContent = teamFor(index) || "Unassigned";
    for (const [base,id] of ID_FIELDS) $(id).value = getField(row, base);
    $("firstName").value = getField(row, "FirstName");
    $("lastName").value = getField(row, "LastName");
    $("ratingsFields").innerHTML = RATING_FIELDS.map(([base,label]) => makeField(base,label,getField(row,base))).join("");
    $("statsFields").innerHTML = STAT_FIELDS.map(([base,label]) => makeField(base,label,getField(row,base))).join("");
    const links = sourceLinks[rowKey(index)] || {};
    $("realgmUrl").value = links.realgm || "";
    $("ratingUrl").value = links.rating || "";
    renderAllPlayers();
  }

  function collectPlayerForm() {
    const row = rows[selectedIndex];
    if (!row) return;
    setField(row,"FirstName",$("firstName").value);
    setField(row,"LastName",$("lastName").value);
    for (const [base,id] of ID_FIELDS) setField(row,base,$(id).value);
    document.querySelectorAll("[data-base]").forEach(input => setField(row,input.dataset.base,input.value));
    sourceLinks[rowKey(selectedIndex)] = {
      realgm: $("realgmUrl").value.trim(),
      rating: $("ratingUrl").value.trim()
    };
    $("editorPlayerTitle").textContent = playerName(row);
    $("selectedTeamTag").textContent = teamFor(selectedIndex) || "Unassigned";
    dirty = true;
    saveLocal();
    renderAllPlayers();
    renderTeamRoster();
    updateStats();
  }

  function seasonLabel(endYear) {
    return (endYear - 1) + "–" + String(endYear).slice(-2);
  }

  function populateBrefSeasons() {
    const select = $("brefSeason");
    if (!select) return;
    const currentEndYear = new Date().getFullYear() + (new Date().getMonth() >= 6 ? 1 : 0);
    const latest = Math.max(2027, currentEndYear);
    const first = 1947;
    select.innerHTML = "";
    for (let year = latest; year >= first; year--) {
      const option = document.createElement("option");
      option.value = String(year);
      option.textContent = seasonLabel(year) + (year === latest ? " (current season)" : "");
      select.appendChild(option);
    }
    // Default to the most recently completed season, not the in-progress season.
    select.value = String(latest - 1);
  }

  function brefWorkerBase() {
    return $("brefWorkerUrl").value.trim().replace(/\/$/, "");
  }

  function setBrefStatus(message, isError = false) {
    const el = $("brefStatus");
    el.textContent = message;
    el.classList.toggle("error-text", isError);
  }

  function normalizePlayerName(name) {
    return String(name || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[’‘]/g, "'").replace(/[–—]/g, "-").replace(/\s+/g, " ").trim();
  }

  function splitBrefName(fullName) {
    const name = normalizePlayerName(fullName);
    const parts = name.split(" ").filter(Boolean);
    if (parts.length <= 1) return { first: name, last: "" };
    const suffixes = ["Jr.", "Jr", "Sr.", "Sr", "II", "III", "IV", "V"];
    let suffix = "";
    if (suffixes.includes(parts[parts.length - 1])) suffix = parts.pop();
    const last = parts.pop() || "";
    return { first: parts.join(" "), last: [last, suffix].filter(Boolean).join(" ") };
  }

  async function loadBrefSeason() {
    const base = brefWorkerBase();
    const season = Number($("brefSeason").value);
    if (selectedIndex < 0 || !rows[selectedIndex]) {
      setBrefStatus("Select the outgoing CSV player from the player list before importing a replacement.", true);
      return;
    }
    if (!base) {
      setBrefStatus("Enter your deployed Cloudflare Worker URL first. See the included README for setup.", true);
      return;
    }
    if (!/^https:\/\//i.test(base)) {
      setBrefStatus("The Worker URL must begin with https://", true);
      return;
    }
    const cacheKey = BREF_CACHE_PREFIX + season + "_" + base;
    try {
      let payload = null;
      try { payload = JSON.parse(sessionStorage.getItem(cacheKey) || "null"); } catch (_) {}
      if (!payload || !Array.isArray(payload.players)) {
        setBrefStatus("Retrieving " + seasonLabel(season) + " season totals from Basketball-Reference…");
        const response = await fetch(base + "/api/players?season=" + encodeURIComponent(season), { method: "GET" });
        if (!response.ok) throw new Error("Data service returned HTTP " + response.status + ".");
        payload = await response.json();
        if (!payload || !Array.isArray(payload.players)) throw new Error(payload && payload.error ? payload.error : "The data service returned an unexpected response.");
        try { sessionStorage.setItem(cacheKey, JSON.stringify(payload)); } catch (_) {}
      }
      brefPlayers = payload.players;
      brefLoadedSeason = season;
      renderBrefMatches();
      setBrefStatus("Loaded " + brefPlayers.length + " player season rows for " + seasonLabel(season) + ". Search for the incoming player below.");
    } catch (err) {
      setBrefStatus("Could not load Basketball-Reference data: " + err.message + " Check the Worker URL and deployment, then try again.", true);
    }
  }

  function renderBrefMatches() {
    const query = $("brefSearch").value.toLowerCase().trim();
    const matches = brefPlayers.filter(p => String(p.player || "").toLowerCase().includes(query)).slice(0, 60);
    const target = $("brefResults");
    target.classList.toggle("empty-state", matches.length === 0);
    if (!matches.length) {
      target.innerHTML = brefPlayers.length ? "<p class='muted'>No matching players. Try another spelling.</p>" : "<p class='muted'>Load a season player list first.</p>";
      return;
    }
    target.innerHTML = matches.map((p, i) => {
      const key = String(p.playerId || p.player) + "|" + String(p.team || "");
      const selected = brefSelectedPlayer && (String(brefSelectedPlayer.playerId || brefSelectedPlayer.player) + "|" + String(brefSelectedPlayer.team || "")) === key;
      return `<button type="button" class="bref-result ${selected ? "selected" : ""}" data-bref-index="${brefPlayers.indexOf(p)}">
        <span class="bref-result-name">${escapeHTML(p.player)}</span>
        <span class="bref-result-meta">${escapeHTML(p.team || "Team unknown")} · ${escapeHTML(p.pos || "Position unknown")} · ${escapeHTML(p.g ?? "—")} G · ${escapeHTML(p.gs ?? "—")} GS · ${escapeHTML(p.pts ?? "—")} PTS</span>
      </button>`;
    }).join("");
  }

  function selectBrefPlayer(player) {
    brefSelectedPlayer = player;
    brefSelectedSourceIndex = selectedIndex;
    const names = splitBrefName(player.player);
    $("brefFirstName").value = names.first;
    $("brefLastName").value = names.last;
    $("brefSelectedSummary").textContent = player.player + " · " + (player.team || "Team unknown") + " · " + seasonLabel(brefLoadedSeason) + " regular season";
    const preview = BREF_STAT_MAP.map(([base, key, label]) => {
      const value = player.stats && player.stats[key] != null && player.stats[key] !== "" ? player.stats[key] : null;
      return `<div class="bref-stat"><span>${escapeHTML(label)}</span><strong>${value == null ? "Not available" : escapeHTML(value)}</strong></div>`;
    }).join("");
    $("brefStatPreview").innerHTML = preview;
    $("brefPreview").hidden = false;
    renderBrefMatches();
    setBrefStatus("Review the incoming player and season totals. Nothing has been changed yet.");
  }

  function applyBrefPlayer() {
    if (selectedIndex < 0 || !rows[selectedIndex]) return setBrefStatus("Select an outgoing CSV player first.", true);
    if (!brefSelectedPlayer) return setBrefStatus("Select an incoming Basketball-Reference player first.", true);
    if (brefSelectedSourceIndex !== selectedIndex) return setBrefStatus("The selected CSV player changed. Select the incoming player again to confirm the replacement target.", true);
    const incomingName = [$("brefFirstName").value.trim(), $("brefLastName").value.trim()].filter(Boolean).join(" ");
    if (!incomingName) return setBrefStatus("Enter a first name or last name for the incoming player.", true);
    const missing = [];
    const row = rows[selectedIndex];
    setField(row, "FirstName", $("brefFirstName").value.trim());
    setField(row, "LastName", $("brefLastName").value.trim());
    for (const [base, key, label] of BREF_STAT_MAP) {
      const value = brefSelectedPlayer.stats && brefSelectedPlayer.stats[key];
      if (value == null || value === "") { missing.push(label); continue; }
      if (!/^\d+$/.test(String(value))) { missing.push(label + " (invalid source value)"); continue; }
      setField(row, base, value);
    }
    delete sourceLinks[rowKey(selectedIndex)];
    dirty = true;
    saveLocal();
    selectPlayer(selectedIndex);
    setBrefStatus("Replaced the selected record with " + incomingName + ". Imported available " + seasonLabel(brefLoadedSeason) + " totals. " + (missing.length ? "Preserved existing values for: " + missing.join(", ") + "." : "All mapped statistics imported."));
    $("brefPreview").hidden = true;
    brefSelectedPlayer = null;
    renderBrefMatches();
    alert("Player replacement applied. Review the edited record and export a CSV backup when ready.");
  }

  function exportBlob(filename, content, type) {
    const blob = new Blob([content], {type});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function exportCSV() {
    if (!headers.length) return;
    const base = currentFileName.replace(/\.csv$/i,"");
    exportBlob(base + "_MODERN.csv", "\uFEFF" + makeCSV(), "text/csv;charset=utf-8");
  }

  function exportAssignmentJSON() {
    const payload = {
      format: "NBA Live 96 Roster Builder team assignments",
      version: 1,
      sourceCsv: currentFileName,
      note: "Assignments refer to zero-based data row indexes in the matching CSV. They are not embedded in the CSV.",
      teams: TEAMS,
      assignments,
      sourceLinks
    };
    exportBlob("nbalive96_team_assignments.json", JSON.stringify(payload,null,2), "application/json");
  }

  function importCSVFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = parseCSV(String(reader.result || "").replace(/^\uFEFF/,""));
        if (parsed.length < 2) throw new Error("The file does not contain a header and player records.");
        const newHeaders = parsed[0];
        const newRows = parsed.slice(1).filter(r => r.some(v => v !== ""));
        if (newRows.some(r => r.length !== newHeaders.length)) {
          throw new Error("Some rows do not have the same number of columns as the header. No data was loaded.");
        }
        if (newHeaders.findIndex(h => h.startsWith("FirstName:")) < 0 ||
            newHeaders.findIndex(h => h.startsWith("LastName:")) < 0) {
          throw new Error("Could not find FirstName and LastName columns. This does not look like the expected NBA Live 96 CSV.");
        }
        headers = newHeaders;
        rows = newRows;
        originalRows = rows.map(r => [...r]);
        brefPlayers = [];
        brefSelectedPlayer = null;
        brefSelectedSourceIndex = -1;
        brefLoadedSeason = null;
        $("brefPreview").hidden = true;
        $("brefResults").textContent = "No Basketball-Reference player list loaded.";
        assignments = {};
        sourceLinks = {};
        currentFileName = file.name;
        selectedIndex = -1;
        selectedTeam = TEAMS[0];
        activateEditor();
        saveLocal();
        alert(`Loaded ${rows.length} player records and ${headers.length} columns.\nTeam assignments start blank and can be created in Team Manager.`);
      } catch (err) { alert("CSV load failed: " + err.message); }
    };
    reader.readAsText(file);
  }

  function activateEditor() {
    setEnabled(true);
    populateTeams();
    updateStats();
    renderTeamRoster();
    renderAllPlayers();
    renderAssignMatches();
    $("editorEmpty").hidden = false;
    $("playerForm").hidden = true;
    $("selectedTeamTag").textContent = "No player selected";
  }

  function switchTab(tab) {
    document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
    document.querySelectorAll(".tab-panel").forEach(p => p.classList.toggle("active", p.id === "tab-" + tab));
  }

  document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => switchTab(b.dataset.tab)));
  $("csvFile").addEventListener("change", e => { if (e.target.files[0]) importCSVFile(e.target.files[0]); e.target.value = ""; });
  $("teamSelect").addEventListener("change", e => { selectedTeam = e.target.value; renderTeamRoster(); });
  $("teamSearch").addEventListener("input", renderTeamRoster);
  $("playerSearch").addEventListener("input", renderAllPlayers);
  $("assignSearch").addEventListener("input", renderAssignMatches);
  $("assignButton").addEventListener("click", () => {
    const index = Number($("assignPlayer").value);
    if (!Number.isInteger(index) || !rows[index]) return alert("Select a player first.");
    Object.keys(assignments).forEach(k => { if (Number(k) === index) delete assignments[k]; });
    assignments[rowKey(index)] = selectedTeam;
    saveLocal(); updateStats(); renderTeamRoster(); renderAllPlayers(); renderAssignMatches();
    if (selectedIndex === index) $("selectedTeamTag").textContent = selectedTeam;
  });
  $("teamRoster").addEventListener("click", e => {
    const player = e.target.closest("[data-player]");
    const unassign = e.target.closest("[data-unassign]");
    if (player) { selectPlayer(Number(player.dataset.player)); switchTab("players"); }
    if (unassign) {
      delete assignments[unassign.dataset.unassign];
      saveLocal(); updateStats(); renderTeamRoster(); renderAllPlayers(); renderAssignMatches();
      if (selectedIndex === Number(unassign.dataset.unassign)) $("selectedTeamTag").textContent = "Unassigned";
    }
  });
  $("allPlayers").addEventListener("click", e => {
    const player = e.target.closest("[data-player]");
    if (player) selectPlayer(Number(player.dataset.player));
  });
  $("playerForm").addEventListener("submit", e => { e.preventDefault(); collectPlayerForm(); $("saveMessage").textContent = "Player changes saved."; });
  $("resetPlayer").addEventListener("click", () => {
    if (selectedIndex < 0 || !confirm("Restore this record to the values from the most recently loaded CSV?")) return;
    rows[selectedIndex] = [...originalRows[selectedIndex]];
    delete sourceLinks[rowKey(selectedIndex)];
    selectPlayer(selectedIndex); saveLocal();
  });
  $("exportCsv").addEventListener("click", exportCSV);
  $("exportAssignments").addEventListener("click", exportAssignmentJSON);
  $("assignmentFile").addEventListener("change", e => {
    const file = e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        const incoming = data.assignments || {};
        const valid = {};
        Object.entries(incoming).forEach(([k,v]) => {
          const i = Number(k);
          if (Number.isInteger(i) && i >= 0 && i < rows.length && TEAMS.includes(v)) valid[String(i)] = v;
        });
        assignments = valid;
        sourceLinks = data.sourceLinks || sourceLinks;
        saveLocal(); updateStats(); renderTeamRoster(); renderAllPlayers(); renderAssignMatches();
        alert("Team assignments loaded. Confirm that this JSON belongs to the currently loaded CSV.");
      } catch (err) { alert("Could not load assignments: " + err.message); }
    };
    reader.readAsText(file); e.target.value = "";
  });
  $("openRealgm").addEventListener("click", () => openSource("realgmUrl"));
  $("openRating").addEventListener("click", () => openSource("ratingUrl"));
  function openSource(id) {
    const value = $(id).value.trim();
    if (!value) return alert("Enter and save a source URL first.");
    try {
      const url = new URL(value);
      if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error();
      window.open(url.href, "_blank", "noopener");
    } catch (_) { alert("Enter a valid http or https URL."); }
  }

  populateBrefSeasons();
  $("brefLoadSeason").addEventListener("click", loadBrefSeason);
  $("brefSeason").addEventListener("change", () => {
    brefPlayers = [];
    brefSelectedPlayer = null;
    brefSelectedSourceIndex = -1;
    brefLoadedSeason = null;
    $("brefPreview").hidden = true;
    $("brefResults").textContent = "Load the selected season to search its players.";
    setBrefStatus("Season changed. Load the new season's player list before selecting a replacement.");
  });
  $("brefSearch").addEventListener("input", renderBrefMatches);
  $("brefResults").addEventListener("click", e => {
    const button = e.target.closest("[data-bref-index]");
    if (!button) return;
    const player = brefPlayers[Number(button.dataset.brefIndex)];
    if (player) selectBrefPlayer(player);
  });
  $("brefApply").addEventListener("click", applyBrefPlayer);
  $("brefClearSelection").addEventListener("click", () => {
    brefSelectedPlayer = null;
    brefSelectedSourceIndex = -1;
    $("brefPreview").hidden = true;
    renderBrefMatches();
    setBrefStatus("Incoming player selection cleared. The CSV has not been changed.");
  });
  $("brefWorkerUrl").addEventListener("change", () => {
    try { localStorage.setItem("nbalive96_bref_worker_url", $("brefWorkerUrl").value.trim()); } catch (_) {}
    brefPlayers = [];
    brefSelectedPlayer = null;
    brefSelectedSourceIndex = -1;
    brefLoadedSeason = null;
    $("brefPreview").hidden = true;
    $("brefResults").textContent = "Load a season after confirming the data service URL.";
    setBrefStatus("Data service URL changed. Load the season list again.");
  });
  try { $("brefWorkerUrl").value = localStorage.getItem("nbalive96_bref_worker_url") || ""; } catch (_) {}

  // Restore a previous local working session, if one exists.
  if (restoreLocal()) {
    activateEditor();
    $("saveMessage").textContent = "Restored browser session. Last saved " + new Date().toLocaleString();
  } else {
    setEnabled(false);
  }
})();