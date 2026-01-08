/* =========================================================
   secretaire.js (Espace Secrétaire)
   - Gestion patients (localStorage)
   - Suppression: refus si RDV actifs (stratégie choisie)
   ========================================================= */

import { initStorageIfNeeded, getPatients, addPatient, deletePatient } from "./storage.js";
import { requireRole, logout } from "./auth.js";
import { el } from "./utils.js";

requireRole("secretaire");
initStorageIfNeeded();

const btnLogout = document.getElementById("btnLogout");
btnLogout.addEventListener("click", logout);

const nom = document.getElementById("nom");
const prenom = document.getElementById("prenom");
const tel = document.getElementById("tel");
const email = document.getElementById("email");
const btnAdd = document.getElementById("btnAdd");
const addMsg = document.getElementById("addMsg");

const search = document.getElementById("search");
const patientsList = document.getElementById("patientsList");

btnAdd.addEventListener("click", onAdd);
search.addEventListener("input", render);

render();

function isValidEmail(v) {
    if (!v) return true; // email optionnel
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}
function isValidTel(v) {
    if (!v) return false;
    return /^[0-9+\s-]{6,20}$/.test(v);
}

function onAdd() {
    addMsg.innerHTML = "";

    const data = {
        nom: nom.value.trim(),
        prenom: prenom.value.trim(),
        tel: tel.value.trim(),
        email: email.value.trim()
    };

    if (!data.nom || !data.prenom) {
        addMsg.innerHTML = `<div class="alert error">Nom et prénom sont requis.</div>`;
        return;
    }
    if (!isValidTel(data.tel)) {
        addMsg.innerHTML = `<div class="alert error">Téléphone invalide.</div>`;
        return;
    }
    if (!isValidEmail(data.email)) {
        addMsg.innerHTML = `<div class="alert error">Email invalide.</div>`;
        return;
    }

    const p = addPatient(data);
    addMsg.innerHTML = `<div class="alert success">Patient ajouté ✅ (${p.prenom} ${p.nom})</div>`;

    nom.value = ""; prenom.value = ""; tel.value = ""; email.value = "";
    render();
}

function render() {
    const q = (search.value || "").trim().toLowerCase();
    const patients = getPatients()
        .filter(p => {
            if (!q) return true;
            return (
                `${p.prenom} ${p.nom}`.toLowerCase().includes(q) ||
                (p.email || "").toLowerCase().includes(q) ||
                (p.tel || "").toLowerCase().includes(q)
            );
        });

    if (patients.length === 0) {
        patientsList.innerHTML = `<div class="alert info">Aucun patient.</div>`;
        return;
    }

    const table = el(`
    <div>
      <div class="alert info">
        🔒 Données locales (RGPD démo). La suppression est bloquée si le patient a des RDV actifs.
      </div>
      <table class="table">
        <thead>
          <tr>
            <th>Nom</th>
            <th>Contact</th>
            <th class="right">Action</th>
          </tr>
        </thead>
        <tbody></tbody>
      </table>
      <div class="row-actions" style="margin-top:10px">
        <button class="btn" id="btnExport">Exporter JSON (optionnel)</button>
      </div>
      <div id="exportMsg"></div>
    </div>
  `);

    const tbody = table.querySelector("tbody");
    for (const p of patients) {
        const tr = el(`
      <tr>
        <td><strong>${p.prenom} ${p.nom}</strong><br><span class="muted">ID: ${p.id}</span></td>
        <td>${p.email ? p.email : "<span class='muted'>(email vide)</span>"}<br>${p.tel}</td>
        <td class="right">
          <button class="btn btn-danger" data-del="${p.id}">Supprimer</button>
        </td>
      </tr>
    `);
        tbody.appendChild(tr);
    }

    patientsList.innerHTML = "";
    patientsList.appendChild(table);

    patientsList.querySelectorAll("[data-del]").forEach(btn => {
        btn.addEventListener("click", () => onDelete(btn.getAttribute("data-del")));
    });

    const btnExport = patientsList.querySelector("#btnExport");
    const exportMsg = patientsList.querySelector("#exportMsg");
    btnExport.addEventListener("click", () => {
        const payload = {
            patients,
            exportedAt: new Date().toISOString()
        };
        // Simple export: affichage JSON + copie
        const txt = JSON.stringify(payload, null, 2);
        navigator.clipboard?.writeText(txt).then(() => {
            exportMsg.innerHTML = `<div class="alert success">JSON copié dans le presse-papiers ✅</div>`;
        }).catch(() => {
            exportMsg.innerHTML = `<div class="alert info"><pre style="white-space:pre-wrap">${txt}</pre></div>`;
        });
    });
}

function onDelete(patientId) {
    if (!confirm("Supprimer ce patient ?")) return;

    const res = deletePatient(patientId);
    if (!res.ok) {
        if (res.reason === "rdv_actifs") {
            alert("Suppression refusée : ce patient a des rendez-vous actifs.");
        } else {
            alert("Erreur: " + res.reason);
        }
        return;
    }

    alert("Patient supprimé ✅");
    render();
}
