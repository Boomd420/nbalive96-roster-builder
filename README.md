# nbalive96-roster-builder
NBA Live 96 Roster Builder
A browser-based companion tool for managing the player records in the NBA Live 96 Sega Genesis roster CSV.
Files
index.html — application interface
editor.js — CSV loading, player editing, team assignment metadata, local save, and export
styles.css — responsive styling
README.md — these instructions
Publish with GitHub Pages
Open the nbalive96-roster-builder repository.
Add the four files above to the repository root (the same level as this README).
Commit the files to the main branch.
In Settings → Pages, choose Deploy from a branch.
Select branch main and folder / (root), then save.
Wait for GitHub Pages to publish. The expected URL is:
https://boomd420.github.io/nbalive96-roster-builder/
Use
Open the published page.
Choose Load original CSV and select NBALIVE96OGROS.CSV.
Open Team Manager. Select a historical team and assign existing player records to it.
Open Player Manager. Select a player and edit their name, physical values, NBA Live 96 abilities, and statistics.
Paste the player's RealGM and NBA2KRating URLs. The buttons open those pages in another tab.
Save player changes.
Use Export CSV to download a new CSV.
Use Download assignments JSON to back up the separate team assignments.
Data handling and limitations
The app preserves the loaded CSV's original headers and column order.
Unknown columns are left unchanged.
The uploaded CSV is not overwritten; export creates a new file.
The current original CSV format has no explicit team-name column. Team assignments are therefore kept in a separate JSON file and browser storage.
Team assignment JSON uses zero-based row indexes. Load it only with the matching CSV in the same row order.
Local browser storage is specific to the browser/device. Export backups regularly, especially before clearing browser data.
Source URLs are saved in local browser project data and are not added to the original CSV.
This first version does not scrape RealGM or NBA2KRating automatically. Those sites may block browser requests or require anti-bot checks. Use their pages as sources and enter verified values manually.
Position, height, weight, school, skin-tone, and unknown field encodings have not been decoded. They are shown/stored as raw values where applicable.
This app does not edit or compile a Genesis ROM. It does not update ROM roster pointer tables or prove compatibility with the original ROM editor.
Historical team list
The initial list contains 27 historical team slots and excludes Toronto, Vancouver, and New Orleans as requested. It includes the Charlotte Hornets historical slot. The franchise identity mapping should be reviewed before final roster population.
Recommended project discipline
Keep an untouched copy of the original CSV.
Work on one team or player at a time.
Verify all imported statistics against the intended season and regular-season/playoff distinction.
Keep team-assignment JSON backups paired with the exact CSV version.
Test exported CSVs in a copy of the ROM editor before using them in a ROM project.
Privacy
The application does not send CSV data to a server. Data is processed in the browser and saved in that browser's local storage. Do not use a shared/public device for private working data.
