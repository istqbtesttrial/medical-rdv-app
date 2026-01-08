/* =========================================================
   storage.js
   DAO localStorage (EF-* / ENF-F-* / ENF-P-02)
   - Modèle de données versionné (meta.schemaVersion)
   - Seed (3 patients, 10 créneaux, 2 RDV) au premier lancement
   - Lecture/écriture sécurisée (try/catch)
   - Ecriture "atomique" (read -> validate -> write) + re-check
   ========================================================= */

import { APP } from "./config.js";

/* ---------- Clés localStorage (versionnées via préfixe) ---------- */
const K = {
    patients: () => `${APP.storagePrefix}patients`,
    disponibilites: () => `${APP.storagePrefix}disponibilites`,
    rendezVous: () => `${APP.storagePrefix}rendezVous`,
    meta: () => `${APP.storagePrefix}meta`,
    // Verrou logique (simule "consultations simultanées" ENF-P-02)
    lock: () => `${APP.storagePrefix}lock`,
};

/* ---------- Helpers bas niveau ---------- */
function nowISO() {
    return new Date().toISOString();
}

function safeParse(json, fallback) {
    try {
        return json ? JSON.parse(json) : fallback;
    } catch (e) {
        console.warn("JSON parse error:", e);
        return fallback;
    }
}

function safeStringify(obj) {
    try {
        return JSON.stringify(obj);
    } catch (e) {
        console.warn("JSON stringify error:", e);
        return "null";
    }
}

function read(key, fallback) {
    try {
        return safeParse(localStorage.getItem(key), fallback);
    } catch (e) {
        console.warn("localStorage read error:", e);
        return fallback;
    }
}

function write(key, value) {
    try {
        localStorage.setItem(key, safeStringify(value));
        return true;
    } catch (e) {
        console.warn("localStorage write error:", e);
        return false;
    }
}

function uid(prefix = "id") {
    // ID suffisamment unique pour une démo locale (pas cryptographique)
    return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

/* =========================================================
   Stratégie impact suppression patient (règle métier)
   CHOIX: Empêcher la suppression si RDV "actifs".
   - Simple, cohérent, évite incohérences (ENF-F-01)
   - Un RDV doit référencer un patient existant.
   ========================================================= */
function hasActiveAppointments(patientId, allRdv) {
    return allRdv.some(r => r.patientId === patientId && r.statut === "actif");
}

/* ---------- Verrou logique (simulation ENF-P-02) ---------- */
/**
 * On prend un lock court au moment d'une réservation/annulation
 * pour éviter écriture concurrente dans 2 onglets.
 */
function acquireLock(ttlMs = 2500) {
    const key = K.lock();
    const current = read(key, null);
    const now = Date.now();

    if (current && current.expiresAt && current.expiresAt > now) {
        return { ok: false, reason: "locked" };
    }
    const token = uid("lock");
    const payload = { token, expiresAt: now + ttlMs };
    write(key, payload);
    // re-check
    const after = read(key, null);
    if (!after || after.token !== token) return { ok: false, reason: "race" };
    return { ok: true, token };
}

function releaseLock(token) {
    const key = K.lock();
    const current = read(key, null);
    if (current && current.token === token) {
        try { localStorage.removeItem(key); } catch(e) {}
    }
}

/* =========================================================
   Initialisation + Seed
   ========================================================= */
export function initStorageIfNeeded() {
    const meta = read(K.meta(), null);

    // Déjà initialisé
    if (meta && meta.schemaVersion === APP.schemaVersion) return;

    // Si version inconnue -> on "reset" pour éviter incohérences en démo
    // (dans un vrai système, on ferait une migration)
    console.warn("Initialisation/mise à niveau du schéma localStorage...");
    resetDemoData(true);
    seedDemoData();
    touchMeta();
}

function touchMeta() {
    const meta = {
        schemaVersion: APP.schemaVersion,
        lastUpdate: nowISO(),
    };
    write(K.meta(), meta);
}

export function resetDemoData(silent = false) {
    try {
        localStorage.removeItem(K.patients());
        localStorage.removeItem(K.disponibilites());
        localStorage.removeItem(K.rendezVous());
        localStorage.removeItem(K.meta());
        localStorage.removeItem(K.lock());
    } catch (e) {
        console.warn("resetDemoData error:", e);
    }
    if (!silent) touchMeta();
}

/**
 * Seed: 3 patients, 10 créneaux, 2 RDV
 * Hypothèse: le médecin définit préalablement ses disponibilités (SRS 2.6)
 */
export function seedDemoData() {
    const p1 = { id: "p_001", nom: "Ben Ali", prenom: "Sana", tel: "22123456", email: "sana@example.com", dateCreation: nowISO() };
    const p2 = { id: "p_002", nom: "Trabelsi", prenom: "Youssef", tel: "55111222", email: "youssef@example.com", dateCreation: nowISO() };
    const p3 = { id: "p_003", nom: "Khalfallah", prenom: "Amira", tel: "99123456", email: "amira@example.com", dateCreation: nowISO() };

    // 2 jours à partir d'aujourd'hui, créneaux 09:00-11:00 (30 min)
    const today = new Date();
    const day1 = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    const day2 = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 2);

    function mkSlots(dateObj, startHour = 9, endHour = 12) {
        const dateISO = dateObj.toISOString().slice(0, 10); // YYYY-MM-DD
        const slots = [];
        let h = startHour;
        let m = 0;
        while (h < endHour) {
            const start = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
            m += 30;
            if (m >= 60) { m = 0; h += 1; }
            const end = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;

            slots.push({
                id: uid("s"),
                dateISO,
                heureDebut: start,
                heureFin: end,
                statut: "libre", // libre | occupe
            });
        }
        return slots;
    }

    const slots = [...mkSlots(day1, 9, 12), ...mkSlots(day2, 9, 12)]; // 12 slots au total
    // On n'en garde que 10 pour la seed demandée
    const disponibilites = slots.slice(0, 10);

    // 2 RDV seed: on occupe 2 slots
    const slotA = disponibilites[1];
    const slotB = disponibilites[6];
    slotA.statut = "occupe";
    slotB.statut = "occupe";

    const rdv1 = {
        id: uid("r"),
        patientId: p1.id,
        slotId: slotA.id,
        motifCourt: "Contrôle",
        dateCreation: nowISO(),
        creeParRole: "patient",
        statut: "actif", // actif | annule
    };
    const rdv2 = {
        id: uid("r"),
        patientId: p3.id,
        slotId: slotB.id,
        motifCourt: "Douleur",
        dateCreation: nowISO(),
        creeParRole: "secretaire",
        statut: "actif",
    };

    write(K.patients(), [p1, p2, p3]);
    write(K.disponibilites(), disponibilites);
    write(K.rendezVous(), [rdv1, rdv2]);
    touchMeta();
}

/* =========================================================
   Accesseurs / DAO
   ========================================================= */
export function getPatients() {
    return read(K.patients(), []);
}
export function setPatients(list) {
    const ok = write(K.patients(), list);
    touchMeta();
    return ok;
}

export function getDisponibilites() {
    return read(K.disponibilites(), []);
}
export function setDisponibilites(list) {
    const ok = write(K.disponibilites(), list);
    touchMeta();
    return ok;
}

export function getRendezVous() {
    return read(K.rendezVous(), []);
}
export function setRendezVous(list) {
    const ok = write(K.rendezVous(), list);
    touchMeta();
    return ok;
}

export function getMeta() {
    return read(K.meta(), { schemaVersion: APP.schemaVersion, lastUpdate: null });
}

/* =========================================================
   Patients (Secrétaire)
   ========================================================= */
export function addPatient({ nom, prenom, tel, email }) {
    const patients = getPatients();
    const p = {
        id: uid("p"),
        nom: (nom || "").trim(),
        prenom: (prenom || "").trim(),
        tel: (tel || "").trim(),
        email: (email || "").trim().toLowerCase(),
        dateCreation: nowISO(),
    };
    patients.push(p);
    setPatients(patients);
    return p;
}

/**
 * Suppression patient
 * - Refus si RDV actifs (règle choisie)
 */
export function deletePatient(patientId) {
    const patients = getPatients();
    const rdv = getRendezVous();
    if (hasActiveAppointments(patientId, rdv)) {
        return { ok: false, reason: "rdv_actifs" };
    }
    const next = patients.filter(p => p.id !== patientId);
    setPatients(next);
    return { ok: true };
}

/* =========================================================
   Disponibilités (Médecin)
   ========================================================= */

/**
 * Ajoute plusieurs créneaux pour une date
 * - Empêche doublons (dateISO + heureDebut + heureFin)
 * - Statut initial: libre
 */
export function addDisponibiliteSlots(dateISO, slots) {
    const list = getDisponibilites();
    const existingKey = new Set(list.map(s => `${s.dateISO}|${s.heureDebut}|${s.heureFin}`));

    const added = [];
    for (const s of slots) {
        const heureDebut = s.heureDebut;
        const heureFin = s.heureFin;
        const k = `${dateISO}|${heureDebut}|${heureFin}`;
        if (existingKey.has(k)) continue;

        const slot = {
            id: uid("s"),
            dateISO,
            heureDebut,
            heureFin,
            statut: "libre",
        };
        list.push(slot);
        existingKey.add(k);
        added.push(slot);
    }

    // tri (pour rendu rapide ENF-P-01)
    list.sort((a,b) => (a.dateISO + a.heureDebut).localeCompare(b.dateISO + b.heureDebut));
    setDisponibilites(list);
    return added;
}

/* =========================================================
   RDV (Patient & Médecin) — cohérence / verrou (EF-03)
   ========================================================= */

/**
 * Réservation RDV
 * - Verrou logique + re-check avant commit (ENF-P-02)
 * - Empêche double RDV même créneau (EF-03)
 * - Vérifie patient existant + slot libre
 */
export function bookRendezVous({ patientId, slotId, motifCourt, creeParRole }) {
    const lock = acquireLock();
    if (!lock.ok) {
        return { ok: false, reason: "lock_conflict" };
    }

    try {
        // read -> validate -> write (atomique)
        const patients = getPatients();
        const slots = getDisponibilites();
        const rdv = getRendezVous();

        const patient = patients.find(p => p.id === patientId);
        if (!patient) return { ok: false, reason: "patient_inexistant" };

        const slot = slots.find(s => s.id === slotId);
        if (!slot) return { ok: false, reason: "slot_inexistant" };
        if (slot.statut !== "libre") return { ok: false, reason: "slot_deja_pris" };

        // Re-check EF-03: aucun RDV actif avec ce slotId
        const already = rdv.some(r => r.slotId === slotId && r.statut === "actif");
        if (already) return { ok: false, reason: "slot_deja_pris" };

        // Commit
        slot.statut = "occupe";
        const newRdv = {
            id: uid("r"),
            patientId,
            slotId,
            motifCourt: (motifCourt || "").trim().slice(0, 60),
            dateCreation: nowISO(),
            creeParRole: creeParRole || "patient",
            statut: "actif",
        };
        rdv.push(newRdv);

        // écritures
        setDisponibilites(slots);
        setRendezVous(rdv);

        return { ok: true, rdv: newRdv };
    } finally {
        releaseLock(lock.token);
    }
}

/**
 * Annulation RDV (patient ou médecin)
 * - Le créneau redevient libre (règle métier)
 */
export function cancelRendezVous(rdvId) {
    const lock = acquireLock();
    if (!lock.ok) {
        return { ok: false, reason: "lock_conflict" };
    }

    try {
        const slots = getDisponibilites();
        const rdv = getRendezVous();

        const item = rdv.find(r => r.id === rdvId);
        if (!item) return { ok: false, reason: "rdv_inexistant" };
        if (item.statut !== "actif") return { ok: false, reason: "deja_annule" };

        // libérer le slot
        const slot = slots.find(s => s.id === item.slotId);
        if (slot) slot.statut = "libre";

        item.statut = "annule";

        setDisponibilites(slots);
        setRendezVous(rdv);

        return { ok: true };
    } finally {
        releaseLock(lock.token);
    }
}

/* =========================================================
   Requêtes pratiques (lecture rapide pour UI)
   ========================================================= */

export function getFreeSlotsByDate(dateISO) {
    // performance: filtrage simple, pas de calcul inutile (ENF-P-01)
    return getDisponibilites().filter(s => s.dateISO === dateISO && s.statut === "libre");
}

export function getAllSlotsByDate(dateISO) {
    return getDisponibilites().filter(s => s.dateISO === dateISO);
}

export function getRdvWithDetails() {
    // jointure locale (petit volume)
    const patients = getPatients();
    const slots = getDisponibilites();
    const rdv = getRendezVous();

    const pMap = new Map(patients.map(p => [p.id, p]));
    const sMap = new Map(slots.map(s => [s.id, s]));

    return rdv.map(r => ({
        ...r,
        patient: pMap.get(r.patientId) || null,
        slot: sMap.get(r.slotId) || null,
    }));
}

export function getActiveRdvForPatient(patientId) {
    return getRdvWithDetails()
        .filter(r => r.patientId === patientId && r.statut === "actif");
}

export function getActiveRdvAll() {
    return getRdvWithDetails().filter(r => r.statut === "actif");
}

/* =========================================================
   RGPD (simulation) — “Supprimer mes données”
   Choix: anonymiser patient + annuler ses RDV actifs
   - cohérent avec EF-03 (libère créneaux)
   - évite suppression brute si RDV actifs
   ========================================================= */
export function deleteOrAnonymizePatientData(patientId) {
    const lock = acquireLock();
    if (!lock.ok) {
        return { ok: false, reason: "lock_conflict" };
    }

    try {
        const patients = getPatients();
        const slots = getDisponibilites();
        const rdv = getRendezVous();

        const p = patients.find(x => x.id === patientId);
        if (!p) return { ok: false, reason: "patient_inexistant" };

        // Annuler RDV actifs du patient + libérer slots
        for (const r of rdv) {
            if (r.patientId === patientId && r.statut === "actif") {
                r.statut = "annule";
                const slot = slots.find(s => s.id === r.slotId);
                if (slot) slot.statut = "libre";
            }
        }

        // Anonymisation (RGPD simulation)
        p.nom = "ANONYME";
        p.prenom = "ANONYME";
        p.tel = "";
        p.email = "";
        // On garde l'id pour cohérence historique (rdv passés)
        // Option: marquer une date
        p.dateAnonymisation = nowISO();

        setDisponibilites(slots);
        setRendezVous(rdv);
        setPatients(patients);

        return { ok: true };
    } finally {
        releaseLock(lock.token);
    }
}
