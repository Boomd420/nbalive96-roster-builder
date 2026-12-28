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

  // Restore a previous local working session, if one exists.
  if (restoreLocal()) {
    activateEditor();
    $("saveMessage").textContent = "Restored browser session. Last saved " + new Date().toLocaleString();
  } else {
    setEnabled(false);
  }
})();