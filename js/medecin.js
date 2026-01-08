/* =========================================================
   medecin.js (Espace Médecin)
   - EF-06: définir disponibilités (slots)
   - EF-05: consulter RDV
   - EF-07: annuler RDV
   - EF-08: planning synthétique + KPIs
   ========================================================= */

import {
    initStorageIfNeeded,
    addDisponibiliteSlots,
    getAllSlotsByDate,
    getActiveRdvAll,
    cancelRendezVous
} from "./storage.js";
import { requireRole, logout } from "./auth.js";
import { el } from "./utils.js";

requireRole("medecin");
initStorageIfNeeded();

document.getElementById("btnLogout").addEventListener("click", logout);

const planning = document.getElementById("planning");

render();

function render() {
    const allActive = getActiveRdvAll();

    // KPI rapides
    const totalRdv = allActive.length;
    const slotsAll = getAllSlots(); // pour KPI global
    const libres = slotsAll.filter(s => s.statut === "libre").length;
    const occupes = slotsAll.filter(s => s.statut === "occupe").length;

    const ui = el(`
    <div>
      <div class="kpi">
        <div class="card"><h2>Total RDV</h2><p><strong>${totalRdv}</strong></p></div>
        <div class="card"><h2>Créneaux libres</h2><p><strong>${libres}</strong></p></div>
        <div class="card"><h2>Créneaux occupés</h2><p><strong>${occupes}</strong></p></div>
      </div>

      <hr class="sep">

      <div class="grid">
        <div class="col-6">
          <div class="card">
            <h2>Définir des disponibilités</h2>
            <div class="form-row">
              <div class="field">
                <label>Date</label>
                <input type="date" id="dDate">
              </div>
              <div class="field">
                <label>Début</label>
                <input type="time" id="dStart" value="09:00">
              </div>
              <div class="field">
                <label>Fin</label>
                <input type="time" id="dEnd" value="12:00">
              </div>
              <div class="field">
                <label>Intervalle</label>
                <select id="dStep">
                  <option value="30" selected>30 min</option>
                  <option value="15">15 min</option>
                </select>
              </div>
              <div class="field-12 row-actions">
                <button class="btn btn-success" id="btnAddSlots">Ajouter créneaux</button>
                <button class="btn" id="btnViewDay">Voir la journée</button>
              </div>
            </div>
            <div id="dMsg"></div>
            <small class="help">Les doublons sont ignorés automatiquement.</small>
          </div>
        </div>

        <div class="col-6">
          <div class="card">
            <h2>Rendez-vous (liste)</h2>
            <div id="rdvList"></div>
          </div>
        </div>

        <div class="col-12">
          <div class="card">
            <h2>Planning synthétique</h2>
            <div id="agenda"></div>
          </div>
        </div>
      </div>
    </div>
  `);

    planning.innerHTML = "";
    planning.appendChild(ui);

    // Defaults date: aujourd'hui + 1
    const today = new Date();
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    ui.querySelector("#dDate").value = d.toISOString().slice(0, 10);

    ui.querySelector("#btnAddSlots").addEventListener("click", () => addSlots(ui));
    ui.querySelector("#btnViewDay").addEventListener("click", () => viewDay(ui));

    renderRdvList(ui.querySelector("#rdvList"));
    renderAgenda(ui.querySelector("#agenda"));
}

function getAllSlots() {
    // petit hack: récupérer par “jour” sur une plage courte n’est pas fiable
    // donc on récupère via storage en important getDisponibilites si besoin.
    // Ici on lit à partir du planning synthétique (simple): on reconstruit en “viewDay”.
    // Mais pour KPI global, on préfère importer getDisponibilites.
    // -> On va faire propre: lecture directe via localStorage (sans dupliquer le DAO).
    try {
        const raw = localStorage.getItem("rdvmed_disponibilites");
        return raw ? JSON.parse(raw) : [];
    } catch {
        return [];
    }
}

function addSlots(root) {
    const dateISO = root.querySelector("#dDate").value;
    const start = root.querySelector("#dStart").value;
    const end = root.querySelector("#dEnd").value;
    const step = parseInt(root.querySelector("#dStep").value, 10);

    const msg = root.querySelector("#dMsg");
    msg.innerHTML = "";

    if (!dateISO || !start || !end) {
        msg.innerHTML = `<div class="alert error">Date / heure début / heure fin requis.</div>`;
        return;
    }
    if (end <= start) {
        msg.innerHTML = `<div class="alert error">La fin doit être après le début.</div>`;
        return;
    }

    const slots = buildSlots(start, end, step);
    const added = addDisponibiliteSlots(dateISO, slots);

    msg.innerHTML = `<div class="alert success">${added.length} créneau(x) ajouté(s) ✅</div>`;
    // Refresh complet (KPIs + listes)
    render();
}

function viewDay(root) {
    const dateISO = root.querySelector("#dDate").value;
    const daySlots = getAllSlotsByDate(dateISO);

    const msg = root.querySelector("#dMsg");
    if (daySlots.length === 0) {
        msg.innerHTML = `<div class="alert info">Aucun créneau pour ${dateISO}.</div>`;
        return;
    }

    const list = daySlots.map(s => {
        const badge = s.statut === "libre" ? "ok" : "warn";
        const label = s.statut === "libre" ? "Libre" : "Occupé";
        return `<div class="alert info"><span class="badge ${badge}">${label}</span> ${s.heureDebut}–${s.heureFin}</div>`;
    }).join("");

    msg.innerHTML = `<div style="margin-top:10px">${list}</div>`;
}

function buildSlots(startHHMM, endHHMM, stepMinutes) {
    // Génère [{heureDebut, heureFin}, ...]
    const [sh, sm] = startHHMM.split(":").map(Number);
    const [eh, em] = endHHMM.split(":").map(Number);
    const start = sh * 60 + sm;
    const end = eh * 60 + em;

    const out = [];
    for (let t = start; t + stepMinutes <= end; t += stepMinutes) {
        out.push({
            heureDebut: toHHMM(t),
            heureFin: toHHMM(t + stepMinutes)
        });
    }
    return out;
}

function toHHMM(totalMin) {
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return `${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}`;
}

function renderRdvList(container) {
    const rdv = getActiveRdvAll();

    if (rdv.length === 0) {
        container.innerHTML = `<div class="alert info">Aucun rendez-vous actif.</div>`;
        return;
    }

    // Tri date + heure
    rdv.sort((a,b) => {
        const ak = (a.slot?.dateISO || "") + (a.slot?.heureDebut || "");
        const bk = (b.slot?.dateISO || "") + (b.slot?.heureDebut || "");
        return ak.localeCompare(bk);
    });

    const table = el(`
    <table class="table">
      <thead>
        <tr>
          <th>Date</th>
          <th>Créneau</th>
          <th>Patient</th>
          <th>Motif</th>
          <th class="right">Action</th>
        </tr>
      </thead>
      <tbody></tbody>
    </table>
  `);

    const tbody = table.querySelector("tbody");
    for (const r of rdv) {
        const patientName = r.patient ? `${r.patient.prenom} ${r.patient.nom}` : "(patient inconnu)";
        const slot = r.slot;
        const tr = el(`
      <tr>
        <td>${slot?.dateISO || "-"}</td>
        <td>${slot ? `${slot.heureDebut}–${slot.heureFin}` : "-"}</td>
        <td>${patientName}</td>
        <td>${r.motifCourt || "<span class='muted'>(non renseigné)</span>"}</td>
        <td class="right"><button class="btn btn-danger" data-cancel="${r.id}">Annuler</button></td>
      </tr>
    `);
        tbody.appendChild(tr);
    }

    container.innerHTML = "";
    container.appendChild(table);

    container.querySelectorAll("[data-cancel]").forEach(btn => {
        btn.addEventListener("click", () => {
            const id = btn.getAttribute("data-cancel");
            if (!confirm("Annuler ce rendez-vous ?")) return;
            const res = cancelRendezVous(id);
            if (!res.ok) {
                alert("Erreur: " + res.reason);
                return;
            }
            alert("Rendez-vous annulé ✅");
            render();
        });
    });
}

function renderAgenda(container) {
    // Planning synthétique (table) : groupé par date
    const slots = getAllSlots().slice().sort((a,b) => (a.dateISO + a.heureDebut).localeCompare(b.dateISO + b.heureDebut));
    if (slots.length === 0) {
        container.innerHTML = `<div class="alert info">Aucune disponibilité définie.</div>`;
        return;
    }

    const byDate = new Map();
    for (const s of slots) {
        if (!byDate.has(s.dateISO)) byDate.set(s.dateISO, []);
        byDate.get(s.dateISO).push(s);
    }

    let html = "";
    for (const [dateISO, daySlots] of byDate.entries()) {
        html += `<h3 style="margin:12px 0 8px">${dateISO}</h3>`;
        html += `
      <table class="table">
        <thead><tr><th>Créneau</th><th>Statut</th></tr></thead>
        <tbody>
          ${daySlots.map(s => {
            const badge = s.statut === "libre" ? "ok" : "warn";
            const label = s.statut === "libre" ? "Libre" : "Occupé";
            return `<tr><td>${s.heureDebut}–${s.heureFin}</td><td><span class="badge ${badge}">${label}</span></td></tr>`;
        }).join("")}
        </tbody>
      </table>
    `;
    }

    container.innerHTML = html;
}
