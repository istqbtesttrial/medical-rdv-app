/* =========================================================
   patient.js (Espace Patient)
   - EF-01: consulter disponibilités
   - EF-02: réserver
   - EF-03: empêcher double réservation (via storage.bookRendezVous)
   - EF-04: annuler RDV
   UX: peu d’étapes (ENF-U-02)
   ========================================================= */

import {
    initStorageIfNeeded,
    getPatients,
    getFreeSlotsByDate,
    bookRendezVous,
    getActiveRdvForPatient,
    cancelRendezVous
} from "./storage.js";

import { el, formatSlot } from "./utils.js";

initStorageIfNeeded();

const dateFilter = document.getElementById("dateFilter");
const slotsContainer = document.getElementById("slotsContainer");
const myRdvContainer = document.getElementById("myRdvContainer");

// Petit “profil patient” (démo) : on demande quel patient utilise l’espace.
// (Sans serveur, on simule via sélection locale)
let selectedPatientId = null;

bootstrapPatientSelection();

dateFilter.addEventListener("change", () => {
    renderSlots();
});

function bootstrapPatientSelection() {
    const patients = getPatients();

    // UI minimal: dropdown en haut des créneaux (simple & clair)
    const box = el(`
    <div class="alert info">
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:space-between">
        <div>
          <strong>Je suis :</strong>
          <span class="muted">choisissez votre profil patient (démo locale)</span>
        </div>
        <div style="min-width:260px">
          <select id="patientSelect"></select>
        </div>
      </div>
    </div>
  `);
    slotsContainer.parentElement.insertBefore(box, slotsContainer);

    const select = box.querySelector("#patientSelect");
    select.innerHTML = patients.map(p => `<option value="${p.id}">${p.prenom} ${p.nom} — ${p.email || p.tel}</option>`).join("");

    selectedPatientId = patients[0]?.id || null;

    select.addEventListener("change", () => {
        selectedPatientId = select.value;
        renderMyAppointments();
    });

    // date par défaut = aujourd’hui + 1 (souvent seed)
    const today = new Date();
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    dateFilter.value = d.toISOString().slice(0, 10);

    renderSlots();
    renderMyAppointments();
}

function renderSlots() {
    const dateISO = dateFilter.value;
    if (!dateISO) {
        slotsContainer.innerHTML = `<div class="alert info">Sélectionnez une date</div>`;
        return;
    }

    const free = getFreeSlotsByDate(dateISO);

    if (free.length === 0) {
        slotsContainer.innerHTML = `<div class="alert warning">Aucun créneau libre pour cette date.</div>`;
        return;
    }

    // Liste + action réserver
    const table = el(`
    <table class="table">
      <thead>
        <tr>
          <th>Créneau</th>
          <th>Motif (court)</th>
          <th class="right">Action</th>
        </tr>
      </thead>
      <tbody></tbody>
    </table>
  `);

    const tbody = table.querySelector("tbody");
    for (const slot of free) {
        const tr = el(`
      <tr>
        <td><span class="badge ok">Libre</span> ${slot.heureDebut}–${slot.heureFin}</td>
        <td><input data-motif="${slot.id}" placeholder="ex: Contrôle" maxlength="60"></td>
        <td class="right"><button class="btn btn-primary" data-book="${slot.id}">Réserver</button></td>
      </tr>
    `);
        tbody.appendChild(tr);
    }

    slotsContainer.innerHTML = "";
    slotsContainer.appendChild(table);

    slotsContainer.querySelectorAll("[data-book]").forEach(btn => {
        btn.addEventListener("click", () => handleBook(btn.getAttribute("data-book")));
    });
}

function handleBook(slotId) {
    if (!selectedPatientId) {
        alert("Aucun patient sélectionné.");
        return;
    }

    // Motif associé
    const motifInput = slotsContainer.querySelector(`input[data-motif="${slotId}"]`);
    const motifCourt = (motifInput?.value || "").trim();

    // Confirmation rapide (ENF-U-02)
    if (!confirm("Confirmer la réservation de ce créneau ?")) return;

    const res = bookRendezVous({
        patientId: selectedPatientId,
        slotId,
        motifCourt,
        creeParRole: "patient"
    });

    if (!res.ok) {
        if (res.reason === "slot_deja_pris") {
            alert("Ce créneau vient d’être réservé. Veuillez choisir un autre créneau.");
        } else if (res.reason === "lock_conflict") {
            alert("Conflit de réservation (simulation multi-onglets). Réessayez.");
        } else {
            alert("Erreur: " + res.reason);
        }
        // Re-rendu (créneau peut avoir changé)
        renderSlots();
        return;
    }

    alert("Rendez-vous réservé ✅");
    renderSlots();
    renderMyAppointments();
}

function renderMyAppointments() {
    if (!selectedPatientId) {
        myRdvContainer.innerHTML = `<div class="alert info">Sélectionnez un patient.</div>`;
        return;
    }

    const list = getActiveRdvForPatient(selectedPatientId);

    if (list.length === 0) {
        myRdvContainer.innerHTML = `<div class="alert info">Aucun rendez-vous actif.</div>`;
        return;
    }

    const table = el(`
    <table class="table">
      <thead>
        <tr>
          <th>Date</th>
          <th>Créneau</th>
          <th>Motif</th>
          <th class="right">Action</th>
        </tr>
      </thead>
      <tbody></tbody>
    </table>
  `);

    const tbody = table.querySelector("tbody");
    for (const r of list) {
        const slot = r.slot;
        const tr = el(`
      <tr>
        <td>${slot?.dateISO || "-"}</td>
        <td>${slot ? `${slot.heureDebut}–${slot.heureFin}` : "-"}</td>
        <td>${r.motifCourt || "<span class='muted'>(non renseigné)</span>"}</td>
        <td class="right"><button class="btn btn-danger" data-cancel="${r.id}">Annuler</button></td>
      </tr>
    `);
        tbody.appendChild(tr);
    }

    myRdvContainer.innerHTML = "";
    myRdvContainer.appendChild(table);

    myRdvContainer.querySelectorAll("[data-cancel]").forEach(btn => {
        btn.addEventListener("click", () => handleCancel(btn.getAttribute("data-cancel")));
    });
}

function handleCancel(rdvId) {
    if (!confirm("Annuler ce rendez-vous ?")) return;

    const res = cancelRendezVous(rdvId);
    if (!res.ok) {
        if (res.reason === "lock_conflict") {
            alert("Conflit (multi-onglets). Réessayez.");
        } else {
            alert("Erreur: " + res.reason);
        }
        renderMyAppointments();
        renderSlots();
        return;
    }

    alert("Rendez-vous annulé ✅");
    renderMyAppointments();
    renderSlots();
}
