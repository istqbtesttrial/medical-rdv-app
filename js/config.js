/* =========================================================
   config.js
   - Paramètres de démo (front-only)
   - Identifiants "locaux" (simulation sécurité ENF-S-01)
   ========================================================= */

export const APP = {
    name: "RDV Médical (Démo)",
    schemaVersion: 1,
    // Préfixe pour éviter collisions localStorage si tu héberges plusieurs démos
    storagePrefix: "rdvmed_",
    // Durée de session (en minutes) pour médecin/secrétaire
    sessionTtlMinutes: 120,
};

/**
 * Comptes internes (démo)
 * ⚠️ IMPORTANT: en GitHub Pages, ce n’est PAS une vraie sécurité.
 * C’est une simulation cohérente (SRS: ENF-S-01 / ENF-S-02).
 */
export const DEMO_ACCOUNTS = {
    medecin: { username: "medecin", password: "medecin123" },
    secretaire: { username: "secretaire", password: "secretaire123" },
};

/**
 * Patient: on autorise accès sans login
 * Option: "code patient" simple si tu veux (activable plus tard).
 */
export const PATIENT_ACCESS = {
    requireCode: false,
    demoCode: "PATIENT-0001",
};
